import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { client, cookieOf, makeUser, outbox, PASSWORDS, resetDb, tokenFromMail } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";
import { flushMail } from "../src/lib/mailer";

const api = client();
const reg = { name: "Sara Student", email: "Sara@Test.dev", password: "Secret123", confirmPassword: "Secret123" };

beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); redis.disconnect(); });

describe("student registration + email verification", () => {
  it("registers an unverified STUDENT, hashes the password, sends a verification email, opens no session", async () => {
    const res = await api.post("/api/v1/auth/register").send(reg);
    expect(res.status).toBe(201);
    expect(res.headers["set-cookie"]).toBeUndefined();
    const row = await prisma.user.findUniqueOrThrow({ where: { email: "sara@test.dev" }, include: { role: true } });
    expect(row.role.name).toBe("STUDENT");
    expect(row.emailVerifiedAt).toBeNull();
    expect(row.passwordHash!.startsWith("$argon2id$")).toBe(true);
    expect(row.passwordHash).not.toContain("Secret123");
    await flushMail();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.subject).toMatch(/Verify/);
    expect(outbox[0]!.text).toContain("http://app.test/verify-email#token=");
  });

  it("ignores any role field: public sign-up can never create a teacher or admin", async () => {
    const res = await api.post("/api/v1/auth/register").send({ ...reg, role: "ADMIN" });
    expect(res.status).toBe(201);
    const row = await prisma.user.findUniqueOrThrow({ where: { email: "sara@test.dev" }, include: { role: true } });
    expect(row.role.name).toBe("STUDENT");
  });

  it("rejects duplicate email, mismatched confirmation and weak passwords", async () => {
    await api.post("/api/v1/auth/register").send(reg);
    expect((await api.post("/api/v1/auth/register").send(reg)).status).toBe(409);
    const mismatch = await api.post("/api/v1/auth/register").send({ ...reg, email: "x@test.dev", confirmPassword: "Other1234" });
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.details[0].path).toBe("confirmPassword");
    expect((await api.post("/api/v1/auth/register").send({ ...reg, email: "y@test.dev", password: "short", confirmPassword: "short" })).status).toBe(400);
  });

  it("blocks login until verified, then verifies with a one-time token", async () => {
    await api.post("/api/v1/auth/register").send(reg);
    const blocked = await api.post("/api/v1/auth/login").send({ email: reg.email, password: reg.password });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("EMAIL_NOT_VERIFIED");

    const token = await tokenFromMail("sara@test.dev");
    expect((await api.post("/api/v1/auth/verify-email").send({ token })).status).toBe(200);
    expect((await api.post("/api/v1/auth/verify-email").send({ token })).status).toBe(400); // single use
    expect((await api.post("/api/v1/auth/login").send({ email: reg.email, password: reg.password })).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { action: "auth.email_verified" } })).toBe(1);
  });

  it("rejects an expired verification token", async () => {
    await api.post("/api/v1/auth/register").send(reg);
    const token = await tokenFromMail("sara@test.dev");
    await prisma.authToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await api.post("/api/v1/auth/verify-email").send({ token });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_TOKEN");
  });

  it("resend invalidates the old link and gives the same answer for unknown emails", async () => {
    await api.post("/api/v1/auth/register").send(reg);
    const first = await tokenFromMail("sara@test.dev");
    const a = await api.post("/api/v1/auth/resend-verification").send({ email: reg.email });
    const b = await api.post("/api/v1/auth/resend-verification").send({ email: "nobody@test.dev" });
    expect(a.status).toBe(200);
    expect(a.body).toEqual(b.body);
    const second = await tokenFromMail("sara@test.dev");
    expect(second).not.toBe(first);
    expect((await api.post("/api/v1/auth/verify-email").send({ token: first })).status).toBe(400);
    expect((await api.post("/api/v1/auth/verify-email").send({ token: second })).status).toBe(200);
  });
});

describe("login, sessions, logout", () => {
  it("logs in, resolves /me, logout revokes the session", async () => {
    const u = await makeUser("STUDENT");
    const login = await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.STUDENT });
    expect(login.status).toBe(200);
    const cookie = cookieOf(login);
    expect((await api.get("/api/v1/auth/me").set("Cookie", cookie)).body.user.role).toBe("STUDENT");
    expect((await api.post("/api/v1/auth/logout").set("Cookie", cookie)).status).toBe(204);
    expect((await api.get("/api/v1/auth/me").set("Cookie", cookie)).status).toBe(401);
    expect(await prisma.auditLog.count({ where: { action: { in: ["auth.login", "auth.logout"] } } })).toBe(2);
  });

  it("uses a browser-session cookie by default and a persistent one with remember=true", async () => {
    const u = await makeUser("STUDENT");
    const plain = await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.STUDENT });
    const remembered = await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.STUDENT, remember: true });
    const c1 = (plain.headers["set-cookie"] as unknown as string[])[0]!;
    const c2 = (remembered.headers["set-cookie"] as unknown as string[])[0]!;
    expect(c1).toMatch(/HttpOnly/);
    expect(c1).toMatch(/SameSite=Lax/);
    expect(c1).not.toMatch(/Expires=/);
    expect(c2).toMatch(/Expires=/);
    const sessions = await prisma.session.findMany({ orderBy: { createdAt: "asc" } });
    expect(sessions[1]!.expiresAt.getTime() - sessions[0]!.expiresAt.getTime()).toBeGreaterThan(24 * 3600_000);
  });

  it("rejects wrong passwords with the same message as unknown emails, and audits failures", async () => {
    const u = await makeUser("STUDENT");
    const a = await api.post("/api/v1/auth/login").send({ email: "nobody@test.dev", password: "Whatever1" });
    const b = await api.post("/api/v1/auth/login").send({ email: u.email, password: "Wrong1234" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body).toEqual(b.body);
    expect(await prisma.auditLog.count({ where: { action: "auth.login_failed" } })).toBe(2);
  });

  it("expired sessions are rejected", async () => {
    const u = await makeUser("STUDENT");
    const cookie = cookieOf(await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.STUDENT }));
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await api.get("/api/v1/auth/me").set("Cookie", cookie)).status).toBe(401);
  });

  it("stores only the SHA-256 of session tokens", async () => {
    const u = await makeUser("STUDENT");
    const token = cookieOf(await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.STUDENT })).split("=")[1];
    const [s] = await prisma.session.findMany();
    expect(s!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(s!.tokenHash).not.toBe(token);
  });

  it("enforces portals: admins only via admin portal, teacher portal only for teachers", async () => {
    const admin = await makeUser("ADMIN");
    const teacher = await makeUser("TEACHER");
    const student = await makeUser("STUDENT");
    expect((await api.post("/api/v1/auth/login").send({ email: admin.email, password: PASSWORDS.ADMIN })).body.error.code).toBe("WRONG_PORTAL");
    expect((await api.post("/api/v1/auth/login").send({ email: admin.email, password: PASSWORDS.ADMIN, portal: "admin" })).status).toBe(200);
    expect((await api.post("/api/v1/auth/login").send({ email: student.email, password: PASSWORDS.STUDENT, portal: "admin" })).status).toBe(403);
    expect((await api.post("/api/v1/auth/login").send({ email: student.email, password: PASSWORDS.STUDENT, portal: "teacher" })).status).toBe(403);
    expect((await api.post("/api/v1/auth/login").send({ email: teacher.email, password: PASSWORDS.TEACHER, portal: "teacher" })).status).toBe(200);
  });
});

describe("password recovery", () => {
  it("gives an identical response for registered and unknown emails", async () => {
    const u = await makeUser("STUDENT");
    const a = await api.post("/api/v1/auth/forgot-password").send({ email: u.email });
    const b = await api.post("/api/v1/auth/forgot-password").send({ email: "ghost@test.dev" });
    expect(a.status).toBe(200);
    expect(a.body).toEqual(b.body);
    await flushMail();
    expect(outbox.map((m) => m.to)).toEqual([u.email]);
  });

  it("resets the password once, stores only a hash, and revokes all sessions", async () => {
    const u = await makeUser("STUDENT");
    const cookie = cookieOf(await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.STUDENT }));
    await api.post("/api/v1/auth/forgot-password").send({ email: u.email });
    const token = await tokenFromMail(u.email);
    const stored = await prisma.authToken.findFirstOrThrow({ where: { type: "PASSWORD_RESET" } });
    expect(stored.tokenHash).not.toBe(token);

    const res = await api.post("/api/v1/auth/reset-password").send({ token, password: "BrandNew123", confirmPassword: "BrandNew123" });
    expect(res.status).toBe(200);
    expect((await api.get("/api/v1/auth/me").set("Cookie", cookie)).status).toBe(401);
    expect((await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.STUDENT })).status).toBe(401);
    expect((await api.post("/api/v1/auth/login").send({ email: u.email, password: "BrandNew123" })).status).toBe(200);

    const reuse = await api.post("/api/v1/auth/reset-password").send({ token, password: "Another123", confirmPassword: "Another123" });
    expect(reuse.status).toBe(400);
    expect(await prisma.auditLog.count({ where: { action: "auth.password_reset" } })).toBe(1);
  });

  it("rejects an expired reset token", async () => {
    const u = await makeUser("STUDENT");
    await api.post("/api/v1/auth/forgot-password").send({ email: u.email });
    const token = await tokenFromMail(u.email);
    await prisma.authToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
    expect((await api.post("/api/v1/auth/reset-password").send({ token, password: "BrandNew123", confirmPassword: "BrandNew123" })).status).toBe(400);
  });

  it("applies the strong policy to admin resets without burning the token on a weak password", async () => {
    const admin = await makeUser("ADMIN");
    await api.post("/api/v1/auth/forgot-password").send({ email: admin.email });
    const token = await tokenFromMail(admin.email);
    expect((await api.post("/api/v1/auth/reset-password").send({ token, password: "weakpass12", confirmPassword: "weakpass12" })).status).toBe(400);
    expect((await api.post("/api/v1/auth/reset-password").send({ token, password: "N3w!Admin-Secret", confirmPassword: "N3w!Admin-Secret" })).status).toBe(200);
  });
});

describe("self-service account", () => {
  it("updates profile, refuses role/email changes, and changes password while signing out other devices", async () => {
    const u = await makeUser("STUDENT");
    const c1 = cookieOf(await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.STUDENT }));
    const c2 = cookieOf(await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.STUDENT }));

    const upd = await api.patch("/api/v1/account").set("Cookie", c1).send({ name: "Sara K", bio: "Loves graphs" });
    expect(upd.status).toBe(200);
    expect(upd.body.account).toMatchObject({ name: "Sara K", bio: "Loves graphs", role: "STUDENT" });

    const sneaky = await api.patch("/api/v1/account").set("Cookie", c1).send({ name: "X Y", role: "ADMIN" });
    expect(sneaky.status).toBe(400);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id }, include: { role: true } })).role.name).toBe("STUDENT");

    const wrong = await api.post("/api/v1/account/password").set("Cookie", c1).send({ currentPassword: "nope", newPassword: "Fresh1234", confirmPassword: "Fresh1234" });
    expect(wrong.status).toBe(400);
    const ok = await api.post("/api/v1/account/password").set("Cookie", c1).send({ currentPassword: PASSWORDS.STUDENT, newPassword: "Fresh1234", confirmPassword: "Fresh1234" });
    expect(ok.status).toBe(200);
    expect(ok.body.otherSessionsRevoked).toBe(1);
    expect((await api.get("/api/v1/account").set("Cookie", c1)).status).toBe(200);
    expect((await api.get("/api/v1/account").set("Cookie", c2)).status).toBe(401);
  });
});
