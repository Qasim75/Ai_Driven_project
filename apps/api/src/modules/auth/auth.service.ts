import argon2 from "argon2";
import type { Role, User } from "@prisma/client";
import { passwordSchemaFor, type RoleName } from "@vn/shared";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { AppError, badRequest, conflict, forbidden, unauthorized } from "../../lib/errors";
import { audit } from "../../lib/audit";
import { sendMailInBackground } from "../../lib/mailer";
import { resetEmail, verificationEmail } from "../../lib/email-templates";
import { consumeToken, issueToken, peekToken } from "./token.service";
import { revokeAllUserSessions } from "./session.service";

export const HASH_OPTS = { type: argon2.argon2id } as const;
export const hashPassword = (pw: string) => argon2.hash(pw, HASH_OPTS);

// Verified against when the email is unknown, so response time doesn't reveal which emails exist.
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= argon2.hash("timing-equaliser-not-a-password", HASH_OPTS));

const INVALID = () => unauthorized("Invalid email or password");
const HOURS = 3600_000;

/** Validates a new password against the rules for the account's role; throws a 400 with field details. */
export function assertPasswordPolicy(password: string, role: RoleName, field = "password") {
  const r = passwordSchemaFor(role).safeParse(password);
  if (!r.success) throw badRequest("Password does not meet the requirements", r.error.issues.map((i) => ({ path: field, message: i.message })));
}

async function registrationEnabled() {
  const s = await prisma.platformSetting.findUnique({ where: { key: "registration.enabled" } });
  return s ? s.value !== false : true;
}

export function sendVerification(user: Pick<User, "id" | "name" | "email">, token: string) {
  sendMailInBackground({ to: user.email, ...verificationEmail(user.name, token) }, "verification");
}

/** Public sign-up: always STUDENT, unverified, no session until the email is confirmed. */
export async function registerStudent(input: { name: string; email: string; password: string }, ip?: string) {
  if (!(await registrationEnabled())) throw forbidden("Registration is currently disabled");
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw conflict("An account with this email already exists");
  const role = await prisma.role.findUniqueOrThrow({ where: { name: "STUDENT" } });
  const passwordHash = await hashPassword(input.password);
  const { user, token } = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { email: input.email, name: input.name, passwordHash, roleId: role.id } });
    const token = await issueToken(user.id, "EMAIL_VERIFICATION", env.VERIFICATION_TTL_HOURS * HOURS, tx);
    return { user, token };
  });
  sendVerification(user, token);
  await audit({ actorId: user.id, action: "auth.register", entity: "User", entityId: user.id, ipAddress: ip });
  return user;
}

type Portal = "user" | "teacher" | "admin";
const PORTAL_ROLES: Record<Portal, RoleName[]> = { user: ["STUDENT", "TEACHER"], teacher: ["TEACHER"], admin: ["ADMIN"] };

/**
 * Order matters for enumeration resistance: lockout, then password, and only after
 * a correct password do we reveal account state (disabled / unverified / wrong portal).
 */
export async function authenticate(input: { email: string; password: string; portal: Portal }, ip?: string): Promise<User & { role: Role }> {
  const user = await prisma.user.findUnique({ where: { email: input.email }, include: { role: true } });
  if (!user || user.deletedAt || !user.passwordHash) {
    await argon2.verify(await getDummyHash(), input.password);
    await audit({ action: "auth.login_failed", entity: "User", metadata: { reason: "unknown_or_unusable_account", portal: input.portal }, ipAddress: ip });
    throw INVALID();
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
    await audit({ actorId: user.id, action: "auth.login_locked", entity: "User", entityId: user.id, ipAddress: ip });
    throw new AppError(429, "ACCOUNT_LOCKED", `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
  }

  if (!(await argon2.verify(user.passwordHash, input.password))) {
    const failed = user.failedLoginCount + 1;
    const lock = failed >= env.LOCKOUT_THRESHOLD;
    await prisma.user.update({
      where: { id: user.id },
      data: lock ? { failedLoginCount: 0, lockedUntil: new Date(Date.now() + env.LOCKOUT_MINUTES * 60_000) } : { failedLoginCount: failed },
    });
    await audit({ actorId: user.id, action: lock ? "auth.account_locked" : "auth.login_failed", entity: "User", entityId: user.id, metadata: { reason: "bad_password", attempt: failed, portal: input.portal }, ipAddress: ip });
    throw INVALID();
  }

  if (!user.isActive) throw new AppError(403, "ACCOUNT_DISABLED", "This account has been deactivated. Contact an administrator.");
  if (!user.emailVerifiedAt) throw new AppError(403, "EMAIL_NOT_VERIFIED", "Verify your email address before signing in.");
  if (!PORTAL_ROLES[input.portal].includes(user.role.name)) {
    const where = user.role.name === "ADMIN" ? "the admin portal" : user.role.name === "TEACHER" ? "the teacher or main sign-in page" : "the main sign-in page";
    throw new AppError(403, "WRONG_PORTAL", `This account signs in through ${where}.`);
  }

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null } });
  return user;
}

/** Always resolves; whether an email was sent is never revealed. */
export async function resendVerification(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.deletedAt || user.emailVerifiedAt || !user.passwordHash || !user.isActive) return;
  const token = await issueToken(user.id, "EMAIL_VERIFICATION", env.VERIFICATION_TTL_HOURS * HOURS);
  sendVerification(user, token);
}

export async function verifyEmail(token: string, ip?: string) {
  const row = await prisma.$transaction(async (tx) => {
    const t = await consumeToken(tx, token, "EMAIL_VERIFICATION");
    if (!t || t.user.deletedAt) return null;
    await tx.user.update({ where: { id: t.userId }, data: { emailVerifiedAt: t.user.emailVerifiedAt ?? new Date() } });
    return t;
  });
  if (!row) throw new AppError(400, "INVALID_TOKEN", "This verification link is invalid or has expired. Request a new one.");
  await audit({ actorId: row.userId, action: "auth.email_verified", entity: "User", entityId: row.userId, ipAddress: ip });
  return row.user;
}

/** Always resolves; the caller sends the same response whether or not the email exists. */
export async function requestPasswordReset(email: string, ip?: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.deletedAt || !user.passwordHash || !user.isActive) return;
  const token = await issueToken(user.id, "PASSWORD_RESET", env.RESET_TTL_MINUTES * 60_000);
  sendMailInBackground({ to: user.email, ...resetEmail(user.name, token) }, "password_reset");
  await audit({ actorId: user.id, action: "auth.password_reset_requested", entity: "User", entityId: user.id, ipAddress: ip });
}

const BAD_RESET = () => new AppError(400, "INVALID_TOKEN", "This reset link is invalid, expired or already used. Request a new one.");

export async function resetPassword(token: string, password: string, ip?: string) {
  const peek = await peekToken(token, "PASSWORD_RESET");
  if (!peek) throw BAD_RESET();
  assertPasswordPolicy(password, peek.user.role.name); // before consuming, so a weak password doesn't burn the link
  const passwordHash = await hashPassword(password);
  const row = await prisma.$transaction(async (tx) => {
    const t = await consumeToken(tx, token, "PASSWORD_RESET");
    if (!t) return null;
    await tx.user.update({
      where: { id: t.userId },
      // The link was delivered to this inbox, which proves ownership of the email.
      data: { passwordHash, failedLoginCount: 0, lockedUntil: null, emailVerifiedAt: t.user.emailVerifiedAt ?? new Date() },
    });
    await revokeAllUserSessions(t.userId, { db: tx });
    return t;
  });
  if (!row) throw BAD_RESET();
  await audit({ actorId: row.userId, action: "auth.password_reset", entity: "User", entityId: row.userId, metadata: { sessionsRevoked: true }, ipAddress: ip });
}

export async function inspectInvitation(token: string) {
  const t = await peekToken(token, "INVITATION");
  if (!t || t.user.passwordHash) throw new AppError(400, "INVALID_TOKEN", "This invitation is invalid, expired or already accepted.");
  return { name: t.user.name, email: t.user.email, role: t.user.role.name };
}

export async function acceptInvitation(token: string, password: string, ip?: string) {
  const peek = await peekToken(token, "INVITATION");
  if (!peek || peek.user.passwordHash) throw new AppError(400, "INVALID_TOKEN", "This invitation is invalid, expired or already accepted.");
  assertPasswordPolicy(password, peek.user.role.name);
  const passwordHash = await hashPassword(password);
  const row = await prisma.$transaction(async (tx) => {
    const t = await consumeToken(tx, token, "INVITATION");
    if (!t || t.user.passwordHash) return null;
    // Opening the emailed link verifies the address.
    await tx.user.update({ where: { id: t.userId }, data: { passwordHash, emailVerifiedAt: new Date() } });
    return t;
  });
  if (!row) throw new AppError(400, "INVALID_TOKEN", "This invitation is invalid, expired or already accepted.");
  await audit({ actorId: row.userId, action: "auth.invitation_accepted", entity: "User", entityId: row.userId, ipAddress: ip });
  return { role: row.user.role.name };
}
