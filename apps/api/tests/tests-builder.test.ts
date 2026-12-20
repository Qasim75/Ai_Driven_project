import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { client, loginAs, makeUser, resetDb } from "./helpers";
import { makeProblem } from "./m3-fixtures";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";

const api = client();
beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); redis.disconnect(); });
const T = "/api/v1/teacher/tests";
const inMin = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

async function base() {
  const t = await loginAs(api, "TEACHER");
  const p1 = await makeProblem(t.user.id, { status: "PUBLISHED", title: "P one" });
  const p2 = await makeProblem(t.user.id, { status: "PUBLISHED", title: "P two" });
  return { ...t, p1, p2 };
}
const createBody = (problems: { problemId: string; marks?: number }[]) => ({ title: "Midterm", startsAt: inMin(60), endsAt: inMin(180), durationMinutes: 90, problems });

describe("test builder", () => {
  it("creates a test with an access code and problems, then edits settings and password", async () => {
    const { cookie, p1 } = await base();
    const res = await api.post(T).set("Cookie", cookie).send({ ...createBody([{ problemId: p1.id }]), accessPassword: "letmein" });
    expect(res.status).toBe(201);
    const t = res.body.test;
    expect(t.accessCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(t).toMatchObject({ status: "DRAFT", hasPassword: true, totalMarks: 100, windowState: "UPCOMING" });
    expect(t.passwordHash).toBeUndefined();
    expect((await prisma.test.findUniqueOrThrow({ where: { id: t.id } })).passwordHash).toMatch(/^\$argon2id\$/);

    const upd = await api.patch(`${T}/${t.id}`).set("Cookie", cookie).send({ maxSubmissionsPerProblem: 5, submissionPolicy: "LAST", wrongAttemptPenalty: 10, allowedLanguages: ["PYTHON", "CPP"], accessPassword: null });
    expect(upd.body.test).toMatchObject({ maxSubmissionsPerProblem: 5, submissionPolicy: "LAST", wrongAttemptPenalty: 10, hasPassword: false });
  });

  it("validates the time window", async () => {
    const { cookie } = await base();
    const bad = await api.post(T).set("Cookie", cookie).send({ title: "Bad", startsAt: inMin(60), endsAt: inMin(30), durationMinutes: 20 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details[0]).toMatchObject({ path: "endsAt" });
    const long = await api.post(T).set("Cookie", cookie).send({ title: "Long", startsAt: inMin(60), endsAt: inMin(90), durationMinutes: 60 });
    expect(long.body.error.details[0].path).toBe("durationMinutes");
    const t = (await api.post(T).set("Cookie", cookie).send(createBody([]))).body.test;
    expect((await api.patch(`${T}/${t.id}`).set("Cookie", cookie).send({ endsAt: inMin(10) })).status).toBe(400); // merged check
  });

  it("adds, removes, reorders problems and sets marks; rejects others' private problems", async () => {
    const { cookie, p1, p2 } = await base();
    const other = await makeUser("TEACHER");
    const foreignDraft = await makeProblem(other.id, { title: "Foreign draft" });
    const bankProblem = await makeProblem(other.id, { status: "PUBLISHED", title: "Bank" });
    const t = (await api.post(T).set("Cookie", cookie).send(createBody([{ problemId: p1.id }]))).body.test;
    const put = await api.put(`${T}/${t.id}/problems`).set("Cookie", cookie).send({ problems: [{ problemId: bankProblem.id, marks: 30 }, { problemId: p2.id, marks: 70 }] });
    expect(put.status).toBe(200);
    expect(put.body.test.problems.map((p: { problem: { title: string }; marks: number }) => [p.problem.title, p.marks])).toEqual([["Bank", 30], ["P two", 70]]);
    expect(put.body.test.totalMarks).toBe(100);
    expect((await api.put(`${T}/${t.id}/problems`).set("Cookie", cookie).send({ problems: [{ problemId: foreignDraft.id, marks: 10 }] })).body.error.code).toBe("INVALID_PROBLEMS");
    expect((await api.put(`${T}/${t.id}/problems`).set("Cookie", cookie).send({ problems: [{ problemId: p1.id, marks: 1 }, { problemId: p1.id, marks: 2 }] })).status).toBe(400);
  });

  it("publishes only valid tests, locks them once open, archives, duplicates", async () => {
    const { cookie, user, p1 } = await base();
    const draftProblem = await makeProblem(user.id, { title: "Still draft" });
    const t = (await api.post(T).set("Cookie", cookie).send(createBody([{ problemId: p1.id }, { problemId: draftProblem.id }]))).body.test;
    const fail = await api.post(`${T}/${t.id}/publish`).set("Cookie", cookie);
    expect(fail.status).toBe(400);
    expect(fail.body.error.details.map((d: { message: string }) => d.message).join(" ")).toMatch(/Still draft.*not published/);
    await api.put(`${T}/${t.id}/problems`).set("Cookie", cookie).send({ problems: [{ problemId: p1.id, marks: 100 }] });
    expect((await api.post(`${T}/${t.id}/publish`).set("Cookie", cookie)).body.test.status).toBe("PUBLISHED");

    await prisma.test.update({ where: { id: t.id }, data: { startsAt: new Date(Date.now() - 60_000) } }); // now open
    expect((await api.patch(`${T}/${t.id}`).set("Cookie", cookie).send({ title: "Changed" })).body.error.code).toBe("TEST_LOCKED");

    const dup = await api.post(`${T}/${t.id}/duplicate`).set("Cookie", cookie);
    expect(dup.body.test).toMatchObject({ status: "DRAFT", sourceTestId: t.id, hasPassword: false });
    expect(dup.body.test.accessCode).not.toBe(t.accessCode);
    expect(dup.body.test.problems).toHaveLength(1);

    expect((await api.post(`${T}/${t.id}/archive`).set("Cookie", cookie)).body.test.status).toBe("ARCHIVED");
  });

  it("assigns students, rejects duplicates and invalid ids, removes only before opening", async () => {
    const { cookie, p1 } = await base();
    const s1 = await makeUser("STUDENT"), s2 = await makeUser("STUDENT");
    const teacher2 = await makeUser("TEACHER");
    const t = (await api.post(T).set("Cookie", cookie).send(createBody([{ problemId: p1.id }]))).body.test;
    const a = await api.post(`${T}/${t.id}/assignments`).set("Cookie", cookie).send({ studentIds: [s1.id, s2.id, teacher2.id] });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ assigned: 2, invalid: [teacher2.id] });
    const dup = await api.post(`${T}/${t.id}/assignments`).set("Cookie", cookie).send({ studentIds: [s1.id] });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("ALREADY_ASSIGNED");
    expect(await prisma.testAssignment.count({ where: { testId: t.id } })).toBe(2);

    const list = await api.get(`${T}/${t.id}/assignments`).set("Cookie", cookie);
    expect(list.body.items.map((i: { status: string }) => i.status)).toEqual(["ASSIGNED", "ASSIGNED"]);
    expect((await api.del(`${T}/${t.id}/assignments/${s2.id}`).set("Cookie", cookie)).status).toBe(204);
    await prisma.test.update({ where: { id: t.id }, data: { startsAt: new Date(Date.now() - 1000) } });
    expect((await api.del(`${T}/${t.id}/assignments/${s1.id}`).set("Cookie", cookie)).body.error.code).toBe("TEST_STARTED");
  });

  it("regenerates the access code; tests are private to their creator", async () => {
    const { cookie, p1 } = await base();
    const other = await loginAs(api, "TEACHER");
    const t = (await api.post(T).set("Cookie", cookie).send(createBody([{ problemId: p1.id }]))).body.test;
    const r = await api.post(`${T}/${t.id}/access-code`).set("Cookie", cookie);
    expect(r.body.test.accessCode).not.toBe(t.accessCode);
    expect((await api.get(`${T}/${t.id}`).set("Cookie", other.cookie)).status).toBe(404);
    expect((await api.patch(`${T}/${t.id}`).set("Cookie", other.cookie).send({ title: "Mine" })).status).toBe(404);
    expect((await api.get(T).set("Cookie", other.cookie)).body.total).toBe(0);
  });

  it("student picker lists only active, activated students", async () => {
    const { cookie } = await base();
    await makeUser("STUDENT", { name: "Ayesha Active" });
    await makeUser("STUDENT", { name: "Ian Inactive", active: false });
    await makeUser("STUDENT", { name: "Pat Pending", password: null });
    const res = await api.get("/api/v1/teacher/students?q=a").set("Cookie", cookie);
    expect(res.body.items.map((s: { name: string }) => s.name)).toEqual(["Ayesha Active"]);
    expect(Object.keys(res.body.items[0]).sort()).toEqual(["email", "id", "name"]);
  });
});
