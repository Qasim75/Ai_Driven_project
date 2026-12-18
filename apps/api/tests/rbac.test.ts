import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { client, loginAs, resetDb } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";

const api = client();
beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); redis.disconnect(); });

const ADMIN_EPS = ["/api/v1/users", "/api/v1/users/stats", "/api/v1/admin/overview", "/api/v1/admin/settings", "/api/v1/users/import/template"];

describe("role-based access control (server side)", () => {
  it("rejects unauthenticated access with 401 everywhere", async () => {
    for (const p of [...ADMIN_EPS, "/api/v1/teacher/overview", "/api/v1/student/overview", "/api/v1/account", "/api/v1/auth/me"]) {
      expect((await api.get(p)).status, p).toBe(401);
    }
  });

  it("student gets 403 on admin and teacher APIs, 200 on student API", async () => {
    const { cookie } = await loginAs(api, "STUDENT");
    for (const p of [...ADMIN_EPS, "/api/v1/teacher/overview"]) expect((await api.get(p).set("Cookie", cookie)).status, p).toBe(403);
    expect((await api.post("/api/v1/users").set("Cookie", cookie).send({ name: "Evil Twin", email: "e@test.dev", role: "TEACHER" })).status).toBe(403);
    expect((await api.get("/api/v1/student/overview").set("Cookie", cookie)).status).toBe(200);
  });

  it("teacher gets 403 on admin and student APIs, 200 on teacher API", async () => {
    const { cookie } = await loginAs(api, "TEACHER");
    for (const p of [...ADMIN_EPS, "/api/v1/student/overview"]) expect((await api.get(p).set("Cookie", cookie)).status, p).toBe(403);
    const t = await api.get("/api/v1/teacher/overview").set("Cookie", cookie);
    expect(t.status).toBe(200);
    expect(t.body).toHaveProperty("activeStudents");
  });

  it("admin reaches admin APIs but not role-specific teacher/student areas", async () => {
    const { cookie } = await loginAs(api, "ADMIN");
    for (const p of ADMIN_EPS) expect((await api.get(p).set("Cookie", cookie)).status, p).toBe(200);
    expect((await api.get("/api/v1/teacher/overview").set("Cookie", cookie)).status).toBe(403);
  });

  it("a deactivated user's live session stops working immediately and they cannot log back in", async () => {
    const admin = await loginAs(api, "ADMIN");
    const student = await loginAs(api, "STUDENT");
    expect((await api.get("/api/v1/student/overview").set("Cookie", student.cookie)).status).toBe(200);
    expect((await api.patch(`/api/v1/users/${student.user.id}/status`).set("Cookie", admin.cookie).send({ isActive: false })).status).toBe(200);
    expect((await api.get("/api/v1/student/overview").set("Cookie", student.cookie)).status).toBe(401);
    const relog = await api.post("/api/v1/auth/login").send({ email: student.user.email, password: "Stud3ntPass" });
    expect(relog.status).toBe(403);
    expect(relog.body.error.code).toBe("ACCOUNT_DISABLED");
  });

  it("even with the DB flag flipped directly (no session revocation), inactive accounts are blocked", async () => {
    const student = await loginAs(api, "STUDENT");
    await prisma.user.update({ where: { id: student.user.id }, data: { isActive: false } });
    expect((await api.get("/api/v1/account").set("Cookie", student.cookie)).status).toBe(401);
  });
});
