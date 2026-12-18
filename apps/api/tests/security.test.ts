import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { client, loginAs, makeUser, PASSWORDS, resetDb } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";
import { env } from "../src/config/env";

const api = client();
beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); redis.disconnect(); });

describe("security controls", () => {
  it("rate-limits auth endpoints per IP", async () => {
    const limited = client({ authRateLimit: 3 });
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await limited.post("/api/v1/auth/login").send({ email: "a@test.dev", password: "x" })).status);
    expect(codes).toEqual([401, 401, 401, 429, 429]);
  });

  it(`locks an account after ${env.LOCKOUT_THRESHOLD} failed logins, even for the right password`, async () => {
    const u = await makeUser("ADMIN");
    for (let i = 0; i < env.LOCKOUT_THRESHOLD; i++) {
      expect((await api.post("/api/v1/auth/login").send({ email: u.email, password: "Wrong-Pass-1!", portal: "admin" })).status).toBe(401);
    }
    const locked = await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.ADMIN, portal: "admin" });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe("ACCOUNT_LOCKED");
    expect(await prisma.auditLog.count({ where: { action: "auth.account_locked" } })).toBe(1);
    // After the lock expires the correct password works and the counter resets.
    await prisma.user.update({ where: { id: u.id }, data: { lockedUntil: new Date(Date.now() - 1) } });
    expect((await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.ADMIN, portal: "admin" })).status).toBe(200);
  });

  it("rejects state-changing requests without the CSRF header or from a foreign Origin", async () => {
    const { cookie, user } = await loginAs(api, "STUDENT");
    const noHeader = await request(api.app).patch("/api/v1/account").set("Cookie", cookie).send({ name: "Hacked Name" });
    expect(noHeader.status).toBe(403);
    const foreign = await api.patch("/api/v1/account").set("Cookie", cookie).set("Origin", "https://evil.example").send({ name: "Hacked Name" });
    expect(foreign.status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).name).not.toBe("Hacked Name");
    const ok = await api.patch("/api/v1/account").set("Cookie", cookie).set("Origin", "http://app.test").send({ name: "Real Name" });
    expect(ok.status).toBe(200);
  });

  it("never writes passwords or tokens into audit logs", async () => {
    const u = await makeUser("STUDENT");
    await api.post("/api/v1/auth/login").send({ email: u.email, password: "Wrong1234" });
    await api.post("/api/v1/auth/login").send({ email: u.email, password: PASSWORDS.STUDENT });
    await api.post("/api/v1/auth/forgot-password").send({ email: u.email });
    const dump = JSON.stringify(await prisma.auditLog.findMany());
    expect(dump).not.toContain("Wrong1234");
    expect(dump).not.toContain(PASSWORDS.STUDENT);
    const t = await prisma.authToken.findFirstOrThrow();
    expect(dump).not.toContain(t.tokenHash);
  });

  it("sets security headers and hides the stack", async () => {
    const res = await api.get("/api/v1/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBeDefined();
    expect(res.headers["x-powered-by"]).toBeUndefined();
    const bad = await api.post("/api/v1/auth/login").set("Content-Type", "application/json").send("{bad");
    expect(bad.body.error.code).toBe("INVALID_JSON");
    expect(JSON.stringify(bad.body)).not.toMatch(/at .*\.ts/);
  });

  it("health reports database and redis up", async () => {
    const res = await api.get("/api/v1/health");
    expect(res.body.services.database.status).toBe("up");
    expect(res.body.services.redis.status).toBe("up");
  });
});
