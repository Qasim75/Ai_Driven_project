import type { Prisma } from "@prisma/client";
import type { ManageableRole, UserStats, UserStatus } from "@vn/shared";
import { env } from "../../config/env";
import { prisma, type Tx } from "../../lib/prisma";
import { badRequest, conflict, forbidden, notFound } from "../../lib/errors";
import { sendMailInBackground } from "../../lib/mailer";
import { invitationEmail } from "../../lib/email-templates";
import { issueToken } from "../auth/token.service";
import { revokeAllUserSessions } from "../auth/session.service";

const NOT_DELETED = { deletedAt: null } as const;
const INVITE_TTL = () => env.INVITE_TTL_HOURS * 3600_000;

export const statusWhere = (s?: UserStatus): Prisma.UserWhereInput =>
  s === "pending" ? { passwordHash: null } : s === "active" ? { isActive: true, passwordHash: { not: null } } : s === "inactive" ? { isActive: false, passwordHash: { not: null } } : {};

export async function userStats(): Promise<UserStats> {
  const [students, teachers, admins, active, inactive, pendingInvitations] = await prisma.$transaction([
    prisma.user.count({ where: { ...NOT_DELETED, role: { name: "STUDENT" } } }),
    prisma.user.count({ where: { ...NOT_DELETED, role: { name: "TEACHER" } } }),
    prisma.user.count({ where: { ...NOT_DELETED, role: { name: "ADMIN" } } }),
    prisma.user.count({ where: { ...NOT_DELETED, ...statusWhere("active") } }),
    prisma.user.count({ where: { ...NOT_DELETED, ...statusWhere("inactive") } }),
    prisma.user.count({ where: { ...NOT_DELETED, ...statusWhere("pending") } }),
  ]);
  return { students, teachers, admins, active, inactive, pendingInvitations };
}

export async function loadManagedUser(id: string) {
  const user = await prisma.user.findFirst({ where: { id, ...NOT_DELETED }, include: { role: true } });
  if (!user) throw notFound("User not found");
  return user;
}

/** Admins manage students and teachers. Other admin accounts are view-only here, and nobody can act on themselves. */
export function assertCanManage(target: { id: string; role: { name: string } }, actorId: string) {
  if (target.id === actorId) throw badRequest("Use your account page to manage your own account");
  if (target.role.name === "ADMIN") throw forbidden("Administrator accounts cannot be changed from user management");
}

export function sendInvitation(user: { name: string; email: string }, role: string, token: string) {
  sendMailInBackground({ to: user.email, ...invitationEmail(user.name, role, token) }, "invitation");
}

/** Creates an invited user (no password) and an invitation token inside the caller's transaction. */
export async function createInvitedUser(tx: Tx, input: { name: string; email: string; role: ManageableRole }, actorId: string) {
  const role = await tx.role.findUniqueOrThrow({ where: { name: input.role } });
  const user = await tx.user.create({ data: { name: input.name, email: input.email, roleId: role.id, createdById: actorId } });
  const token = await issueToken(user.id, "INVITATION", INVITE_TTL(), tx);
  return { user, token };
}

export async function createUser(input: { name: string; email: string; role: ManageableRole }, actorId: string) {
  if (await prisma.user.findUnique({ where: { email: input.email } })) throw conflict("An account with this email already exists");
  const { user, token } = await prisma.$transaction((tx) => createInvitedUser(tx, input, actorId));
  sendInvitation(user, input.role, token);
  return prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { role: true } });
}

export async function resendInvitation(id: string, actorId: string) {
  const user = await loadManagedUser(id);
  assertCanManage(user, actorId);
  if (user.passwordHash) throw badRequest("This user has already accepted their invitation");
  const token = await issueToken(user.id, "INVITATION", INVITE_TTL());
  sendInvitation(user, user.role.name, token);
  return user;
}

/**
 * Safe delete: the row is kept (so future submissions, grades and audit history keep their
 * foreign keys) but personal data is removed, sessions and tokens are revoked, and the email
 * is freed for reuse.
 */
export async function softDeleteUser(id: string, confirmEmail: string, actorId: string) {
  const user = await loadManagedUser(id);
  assertCanManage(user, actorId);
  if (confirmEmail !== user.email) throw badRequest("Type the user's email address exactly to confirm deletion");
  await prisma.$transaction(async (tx) => {
    await revokeAllUserSessions(user.id, { db: tx });
    await tx.authToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await tx.user.update({
      where: { id: user.id },
      data: {
        deletedAt: new Date(), isActive: false, passwordHash: null, bio: null,
        name: "Deleted user", email: `deleted+${user.id}@users.invalid`,
      },
    });
  });
  return user;
}
