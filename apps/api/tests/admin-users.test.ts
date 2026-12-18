import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { client, cookieOf, loginAs, makeUser, resetDb, tokenFromMail } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";

const api = client();
beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); redis.disconnect(); });

describe("admin user management", () => {
  it("creates a teacher by invitation; the teacher accepts, sets a password and signs in", async () => {
    const { cookie } = await loginAs(api, "ADMIN");
    const res = await api.post("/api/v1/users").set("Cookie", cookie).send({ name: "Grace Hopper", email: "grace@uni.edu", role: "TEACHER" });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ role: "TEACHER", status: "pending" });

    const token = await tokenFromMail("grace@uni.edu");
    const inspect = await api.post("/api/v1/auth/invitations/inspect").send({ token });
    expect(inspect.body.invitation).toEqual({ name: "Grace Hopper", email: "grace@uni.edu", role: "TEACHER" });

    expect((await api.post("/api/v1/auth/invitations/accept").send({ token, password: "short", confirmPassword: "short" })).status).toBe(400);
    expect((await api.post("/api/v1/auth/invitations/accept").send({ token, password: "Cobol1959", confirmPassword: "Cobol1959" })).status).toBe(200);
    expect((await api.post("/api/v1/auth/invitations/accept").send({ token, password: "Cobol1959", confirmPassword: "Cobol1959" })).status).toBe(400);

    const login = await api.post("/api/v1/auth/login").send({ email: "grace@uni.edu", password: "Cobol1959", portal: "teacher" });
    expect(login.status).toBe(200);
    expect(await prisma.auditLog.count({ where: { action: { in: ["user.create", "auth.invitation_accepted"] } } })).toBe(2);
  });

  it("refuses to create admins or duplicates", async () => {
    const { cookie } = await loginAs(api, "ADMIN");
    expect((await api.post("/api/v1/users").set("Cookie", cookie).send({ name: "New Admin", email: "a2@uni.edu", role: "ADMIN" })).status).toBe(400);
    await api.post("/api/v1/users").set("Cookie", cookie).send({ name: "Dup Licate", email: "d@uni.edu", role: "STUDENT" });
    expect((await api.post("/api/v1/users").set("Cookie", cookie).send({ name: "Dup Licate", email: "D@uni.edu", role: "STUDENT" })).status).toBe(409);
  });

  it("lists with role, status and search filters, pagination and stats", async () => {
    const { cookie } = await loginAs(api, "ADMIN");
    await makeUser("STUDENT", { name: "Alice Active", email: "alice@uni.edu" });
    await makeUser("STUDENT", { name: "Ian Inactive", email: "ian@uni.edu", active: false });
    await makeUser("TEACHER", { name: "Tina Teacher", email: "tina@uni.edu" });
    await makeUser("STUDENT", { name: "Pat Pending", email: "pat@uni.edu", password: null, verified: false });

    const get = (q: string) => api.get(`/api/v1/users?${q}`).set("Cookie", cookie);
    expect((await get("role=STUDENT")).body.total).toBe(3);
    expect((await get("role=TEACHER")).body.total).toBe(1);
    expect((await get("status=inactive")).body.items.map((u: { name: string }) => u.name)).toEqual(["Ian Inactive"]);
    expect((await get("status=pending")).body.items.map((u: { name: string }) => u.name)).toEqual(["Pat Pending"]);
    expect((await get("q=TINA")).body.total).toBe(1);
    const page = await get("pageSize=2&page=2&sort=name&order=asc");
    expect(page.body.items).toHaveLength(2);
    expect(page.body.total).toBe(5);

    const stats = (await api.get("/api/v1/users/stats").set("Cookie", cookie)).body.stats;
    expect(stats).toEqual({ students: 3, teachers: 1, admins: 1, active: 3, inactive: 1, pendingInvitations: 1 });
  });

  it("updates name and role; a role change is audited and ends the user's sessions", async () => {
    const admin = await loginAs(api, "ADMIN");
    const student = await loginAs(api, "STUDENT");
    const res = await api.patch(`/api/v1/users/${student.user.id}`).set("Cookie", admin.cookie).send({ name: "Promoted Person", role: "TEACHER" });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ name: "Promoted Person", role: "TEACHER" });
    expect((await api.get("/api/v1/account").set("Cookie", student.cookie)).status).toBe(401);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "user.role_change" } });
    expect(log.metadata).toEqual({ from: "STUDENT", to: "TEACHER" });
    expect((await api.patch(`/api/v1/users/${student.user.id}`).set("Cookie", admin.cookie).send({ role: "ADMIN" })).status).toBe(400);
  });

  it("cannot manage itself or other admins", async () => {
    const admin = await loginAs(api, "ADMIN");
    const other = await makeUser("ADMIN");
    expect((await api.patch(`/api/v1/users/${admin.user.id}/status`).set("Cookie", admin.cookie).send({ isActive: false })).status).toBe(400);
    expect((await api.patch(`/api/v1/users/${other.id}/status`).set("Cookie", admin.cookie).send({ isActive: false })).status).toBe(403);
  });

  it("deactivates and reactivates (also clearing a lockout), auditing both", async () => {
    const admin = await loginAs(api, "ADMIN");
    const s = await makeUser("STUDENT");
    await prisma.user.update({ where: { id: s.id }, data: { lockedUntil: new Date(Date.now() + 600_000) } });
    expect((await api.patch(`/api/v1/users/${s.id}/status`).set("Cookie", admin.cookie).send({ isActive: false })).body.user.status).toBe("inactive");
    expect((await api.patch(`/api/v1/users/${s.id}/status`).set("Cookie", admin.cookie).send({ isActive: true })).body.user.status).toBe("active");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: s.id } })).lockedUntil).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: { in: ["user.deactivate", "user.reactivate"] } } })).toBe(2);
  });

  it("deletes safely: requires email confirmation, anonymises, keeps the row and its audit history", async () => {
    const admin = await loginAs(api, "ADMIN");
    const s = await loginAs(api, "STUDENT", { email: "gone@uni.edu" });
    await api.patch("/api/v1/account").set("Cookie", s.cookie).send({ bio: "secret bio" });

    expect((await api.del(`/api/v1/users/${s.user.id}`).set("Cookie", admin.cookie).send({ confirmEmail: "wrong@uni.edu" })).status).toBe(400);
    expect((await api.del(`/api/v1/users/${s.user.id}`).set("Cookie", admin.cookie).send({ confirmEmail: "gone@uni.edu" })).status).toBe(204);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: s.user.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(row).toMatchObject({ name: "Deleted user", bio: null, passwordHash: null, isActive: false });
    expect(row.email).not.toContain("gone@uni.edu");
    expect(await prisma.auditLog.count({ where: { actorId: s.user.id } })).toBeGreaterThan(0); // history preserved
    expect((await api.get("/api/v1/account").set("Cookie", s.cookie)).status).toBe(401);
    expect((await api.get(`/api/v1/users/${s.user.id}`).set("Cookie", admin.cookie)).status).toBe(404);
    // Email is free to be used again
    expect((await api.post("/api/v1/users").set("Cookie", admin.cookie).send({ name: "New Person", email: "gone@uni.edu", role: "STUDENT" })).status).toBe(201);
  });

  it("resends an invitation, invalidating the previous link", async () => {
    const { cookie } = await loginAs(api, "ADMIN");
    const { body } = await api.post("/api/v1/users").set("Cookie", cookie).send({ name: "Late Comer", email: "late@uni.edu", role: "STUDENT" });
    const first = await tokenFromMail("late@uni.edu");
    expect((await api.post(`/api/v1/users/${body.user.id}/invitation`).set("Cookie", cookie)).status).toBe(200);
    const second = await tokenFromMail("late@uni.edu");
    expect((await api.post("/api/v1/auth/invitations/inspect").send({ token: first })).status).toBe(400);
    expect((await api.post("/api/v1/auth/invitations/inspect").send({ token: second })).status).toBe(200);
  });

  it("shows user details with history", async () => {
    const { cookie } = await loginAs(api, "ADMIN");
    const s = await makeUser("STUDENT");
    cookieOf(await api.post("/api/v1/auth/login").send({ email: s.email, password: "Stud3ntPass" }));
    const res = await api.get(`/api/v1/users/${s.id}`).set("Cookie", cookie);
    expect(res.body.user.activeSessions).toBe(1);
    expect(res.body.history.map((h: { action: string }) => h.action)).toContain("auth.login");
  });
});
