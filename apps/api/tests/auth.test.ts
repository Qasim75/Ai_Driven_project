import { resetDb, createAdmin } from "./helpers";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";

const app = createApp();
const student = { name: "Sara Student", email: "Sara@Test.dev", password: "Secret123", role: "STUDENT" };

const cookieOf = (res: request.Response) => (res.headers["set-cookie"] as unknown as string[])[0].split(";")[0];

beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); redis.disconnect(); });

describe("registration", () => {
  it("creates a user, hashes the password and sets an httpOnly cookie", async () => {
    const res = await request(app).post("/api/v1/auth/register").send(student);
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: "sara@test.dev", role: "STUDENT" });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.headers["set-cookie"][0]).toMatch(/HttpOnly/);
    const row = await prisma.user.findUniqueOrThrow({ where: { email: "sara@test.dev" } });
    expect(row.passwordHash).not.toContain("Secret123");
    expect(row.passwordHash.startsWith("$argon2id$")).toBe(true);
  });

  it("rejects self-registration as ADMIN", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({ ...student, role: "ADMIN" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects weak passwords and duplicate emails", async () => {
    expect((await request(app).post("/api/v1/auth/register").send({ ...student, password: "short" })).status).toBe(400);
    await request(app).post("/api/v1/auth/register").send(student);
    expect((await request(app).post("/api/v1/auth/register").send(student)).status).toBe(409);
  });

  it("respects the registration.enabled setting", async () => {
    await prisma.platformSetting.update({ where: { key: "registration.enabled" }, data: { value: false } });
    expect((await request(app).post("/api/v1/auth/register").send(student)).status).toBe(403);
  });
});

describe("login, session and logout", () => {
  it("logs in, resolves /me, then logout invalidates the session", async () => {
    await request(app).post("/api/v1/auth/register").send(student);
    const login = await request(app).post("/api/v1/auth/login").send({ email: student.email, password: student.password });
    expect(login.status).toBe(200);
    const cookie = cookieOf(login);

    const me = await request(app).get("/api/v1/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe("STUDENT");

    expect((await request(app).post("/api/v1/auth/logout").set("Cookie", cookie)).status).toBe(204);
    expect((await request(app).get("/api/v1/auth/me").set("Cookie", cookie)).status).toBe(401);
  });

  it("/auth/session returns null for anonymous and the user when signed in", async () => {
    expect((await request(app).get("/api/v1/auth/session")).body).toEqual({ user: null });
    const reg = await request(app).post("/api/v1/auth/register").send(student);
    const res = await request(app).get("/api/v1/auth/session").set("Cookie", cookieOf(reg));
    expect(res.body.user.email).toBe("sara@test.dev");
  });

  it("stores only a hash of the session token", async () => {
    const res = await request(app).post("/api/v1/auth/register").send(student);
    const token = cookieOf(res).split("=")[1];
    const sessions = await prisma.session.findMany();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].tokenHash).not.toBe(token);
  });

  it("returns the same error for unknown email and wrong password", async () => {
    await request(app).post("/api/v1/auth/register").send(student);
    const a = await request(app).post("/api/v1/auth/login").send({ email: "nobody@test.dev", password: "Secret123" });
    const b = await request(app).post("/api/v1/auth/login").send({ email: student.email, password: "Wrong1234" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it("separates admin and user portals", async () => {
    await createAdmin();
    expect((await request(app).post("/api/v1/auth/login").send({ email: "admin@test.dev", password: "AdminPass123" })).status).toBe(403);
    expect((await request(app).post("/api/v1/auth/login").send({ email: "admin@test.dev", password: "AdminPass123", portal: "admin" })).status).toBe(200);
    await request(app).post("/api/v1/auth/register").send(student);
    expect((await request(app).post("/api/v1/auth/login").send({ email: student.email, password: student.password, portal: "admin" })).status).toBe(403);
  });
});

describe("role-based authorization", () => {
  it("blocks anonymous and non-admin users from admin routes", async () => {
    expect((await request(app).get("/api/v1/admin/overview")).status).toBe(401);
    const reg = await request(app).post("/api/v1/auth/register").send(student);
    const res = await request(app).get("/api/v1/admin/overview").set("Cookie", cookieOf(reg));
    expect(res.status).toBe(403);
    expect((await request(app).get("/api/v1/users").set("Cookie", cookieOf(reg))).status).toBe(403);
  });

  it("lets an admin list users, deactivate one, and that user's sessions die", async () => {
    await createAdmin();
    const adminLogin = await request(app).post("/api/v1/auth/login").send({ email: "admin@test.dev", password: "AdminPass123", portal: "admin" });
    const adminCookie = cookieOf(adminLogin);
    const reg = await request(app).post("/api/v1/auth/register").send(student);
    const studentCookie = cookieOf(reg);

    const overview = await request(app).get("/api/v1/admin/overview").set("Cookie", adminCookie);
    expect(overview.body.users).toMatchObject({ ADMIN: 1, STUDENT: 1, TEACHER: 0 });

    const list = await request(app).get("/api/v1/users?role=STUDENT").set("Cookie", adminCookie);
    expect(list.body.total).toBe(1);

    const off = await request(app).patch(`/api/v1/users/${reg.body.user.id}/status`).set("Cookie", adminCookie).send({ isActive: false });
    expect(off.status).toBe(200);
    expect((await request(app).get("/api/v1/auth/me").set("Cookie", studentCookie)).status).toBe(401);
    expect(await prisma.auditLog.count({ where: { action: "user.deactivate" } })).toBe(1);
  });

  it("lets an admin update a platform setting", async () => {
    await createAdmin();
    const adminCookie = cookieOf(await request(app).post("/api/v1/auth/login").send({ email: "admin@test.dev", password: "AdminPass123", portal: "admin" }));
    const res = await request(app).patch("/api/v1/admin/settings/registration.enabled").set("Cookie", adminCookie).send({ value: false });
    expect(res.status).toBe(200);
    expect(res.body.setting.value).toBe(false);
  });
});

describe("health and errors", () => {
  it("reports database and redis up", async () => {
    const res = await request(app).get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body.services.database.status).toBe("up");
    expect(res.body.services.redis.status).toBe("up");
  });
  it("returns JSON 404 for unknown routes and 400 for malformed JSON", async () => {
    expect((await request(app).get("/api/v1/nope")).status).toBe(404);
    const bad = await request(app).post("/api/v1/auth/login").set("Content-Type", "application/json").send("{bad");
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("INVALID_JSON");
  });
  it("sets security headers", async () => {
    const res = await request(app).get("/api/v1/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});
