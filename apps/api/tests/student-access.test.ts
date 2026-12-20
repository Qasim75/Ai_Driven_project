import { afterAll, beforeEach, describe, expect, it } from "vitest";
import argon2 from "argon2";
import { client, loginAs, makeUser, resetDb } from "./helpers";
import { assertNoSecrets, makeProblem, makeTest } from "./m3-fixtures";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";

const api = client();
beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); redis.disconnect(); });
const S = "/api/v1/student";

async function world() {
  const teacher = await makeUser("TEACHER", { name: "Ms Teacher" });
  const student = await loginAs(api, "STUDENT");
  const p1 = await makeProblem(teacher.id, { status: "PUBLISHED", title: "Open problem" });
  const p2 = await makeProblem(teacher.id, { status: "PUBLISHED", title: "Other problem" });
  return { teacher, student, p1, p2 };
}

describe("student tests", () => {
  it("lists assigned published tests with safe fields only", async () => {
    const { teacher, student, p1 } = await world();
    const t = await makeTest(teacher.id, [p1.id], { passwordHash: await argon2.hash("pw1234") });
    const draft = await makeTest(teacher.id, [p1.id], { status: "DRAFT" });
    await prisma.testAssignment.createMany({ data: [{ testId: t.id, studentId: student.user.id }, { testId: draft.id, studentId: student.user.id }] });
    const res = await api.get(`${S}/tests`).set("Cookie", student.cookie);
    expect(res.body.items).toHaveLength(1);
    const item = res.body.items[0];
    expect(item).toMatchObject({ title: t.title, teacher: { name: "Ms Teacher" }, requiresPassword: true, windowState: "OPEN", problemCount: 1, assignment: { status: "ASSIGNED" } });
    expect(item.accessCode).toBeUndefined();
    expect(item.passwordHash).toBeUndefined();
    expect(res.body.serverTime).toBeTruthy();
  });

  it("joins an open assigned test (with password) and then sees its problems", async () => {
    const { teacher, student, p1 } = await world();
    const t = await makeTest(teacher.id, [p1.id], { passwordHash: await argon2.hash("pw1234") });
    await prisma.testAssignment.create({ data: { testId: t.id, studentId: student.user.id } });
    expect((await api.get(`${S}/tests/${t.id}`).set("Cookie", student.cookie)).body.problems).toEqual([]); // not joined yet
    expect((await api.post(`${S}/tests/${t.id}/join`).set("Cookie", student.cookie).send({ password: "wrong" })).body.error.code).toBe("INVALID_TEST_PASSWORD");
    expect((await api.post(`${S}/tests/${t.id}/join`).set("Cookie", student.cookie).send({ password: "pw1234" })).status).toBe(200);
    const detail = await api.get(`${S}/tests/${t.id}`).set("Cookie", student.cookie);
    expect(detail.body.test.assignment.status).toBe("JOINED");
    expect(detail.body.problems.map((p: { title: string; marks: number }) => [p.title, p.marks])).toEqual([["Open problem", 50]]);
    assertNoSecrets(detail.body, "test detail");
  });

  it("enforces the time window with server time", async () => {
    const { teacher, student, p1 } = await world();
    const future = await makeTest(teacher.id, [p1.id], { startsInMin: 30 });
    const past = await makeTest(teacher.id, [p1.id], { startsInMin: -120, endsInMin: -10 });
    await prisma.testAssignment.createMany({ data: [{ testId: future.id, studentId: student.user.id }, { testId: past.id, studentId: student.user.id }] });
    expect((await api.post(`${S}/tests/${future.id}/join`).set("Cookie", student.cookie).send({})).body.error.code).toBe("TEST_NOT_OPEN");
    expect((await api.post(`${S}/tests/${past.id}/join`).set("Cookie", student.cookie).send({})).body.error.code).toBe("TEST_CLOSED");
    const states = (await api.get(`${S}/tests`).set("Cookie", student.cookie)).body.items.map((i: { windowState: string }) => i.windowState).sort();
    expect(states).toEqual(["CLOSED", "UPCOMING"]);
  });

  it("joins by access code only when enabled; invalid codes get one generic error", async () => {
    const { teacher, student, p1 } = await world();
    await makeTest(teacher.id, [p1.id], { allowCodeJoin: true, accessCode: "JOINME23" });
    await makeTest(teacher.id, [p1.id], { allowCodeJoin: false, accessCode: "NOJOIN23" });
    const bad = await api.post(`${S}/tests/join-by-code`).set("Cookie", student.cookie).send({ accessCode: "WRONG999" });
    const disabled = await api.post(`${S}/tests/join-by-code`).set("Cookie", student.cookie).send({ accessCode: "NOJOIN23" });
    expect(bad.status).toBe(404);
    expect(bad.body).toEqual(disabled.body);
    const ok = await api.post(`${S}/tests/join-by-code`).set("Cookie", student.cookie).send({ accessCode: "joinme23" });
    expect(ok.status).toBe(201);
    const a = await prisma.testAssignment.findFirstOrThrow({ where: { studentId: student.user.id } });
    expect(a).toMatchObject({ status: "JOINED", source: "ACCESS_CODE" });
  });

  it("returns 404 for tests the student isn't assigned to", async () => {
    const { teacher, student, p1 } = await world();
    const t = await makeTest(teacher.id, [p1.id]);
    expect((await api.get(`${S}/tests/${t.id}`).set("Cookie", student.cookie)).status).toBe(404);
    expect((await api.post(`${S}/tests/${t.id}/join`).set("Cookie", student.cookie).send({})).status).toBe(404);
  });

  it("rate-limits join attempts", async () => {
    const limited = client({ sensitiveRateLimit: 3 });
    const { student } = await world();
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await limited.post(`${S}/tests/join-by-code`).set("Cookie", student.cookie).send({ accessCode: "GUESS" + i })).status);
    expect(codes).toEqual([404, 404, 404, 429, 429]);
  });
});

describe("student problem access and hidden-data isolation", () => {
  it("shows public examples and starter code only; no hidden cases, reference or notes anywhere", async () => {
    const { teacher, student, p1 } = await world();
    const t = await makeTest(teacher.id, [p1.id]);
    await prisma.testAssignment.create({ data: { testId: t.id, studentId: student.user.id, status: "JOINED", joinedAt: new Date() } });
    const res = await api.get(`${S}/problems/${p1.id}`).set("Cookie", student.cookie);
    expect(res.status).toBe(200);
    const p = res.body.problem;
    expect(p.examples.map((e: { input: string }) => e.input)).toEqual(["1 2", "5 5"]);
    expect(p.starterCode).toHaveLength(5);
    expect(Object.keys(p).sort()).toEqual(["category", "constraints", "difficulty", "examples", "explanation", "id", "inputFormat", "languages", "marks", "memoryLimitMb", "outputFormat", "slug", "starterCode", "statement", "tags", "timeLimitMs", "title"]);
    expect(Object.keys(p.examples[0]).sort()).toEqual(["description", "expectedOutput", "input", "number"]);

    // Sweep every student endpoint, including manipulated query strings, for leaked secrets.
    const urls = [`${S}/tests`, `${S}/tests/${t.id}`, `${S}/problems`, `${S}/problems/${p1.id}`, `${S}/problems/${p1.id}?testId=${t.id}`,
      `${S}/problems/${p1.id}?include=testCases&hidden=true`, `${S}/problems/${p1.id}?isHidden=true`];
    for (const u of urls) {
      const r = await api.get(u).set("Cookie", student.cookie);
      assertNoSecrets(r.body, u);
    }
  });

  it("filters starter languages to the test's allowed languages", async () => {
    const { teacher, student, p1 } = await world();
    const t = await makeTest(teacher.id, [p1.id]);
    await prisma.test.update({ where: { id: t.id }, data: { allowedLanguages: ["PYTHON", "JAVA"] } });
    await prisma.testAssignment.create({ data: { testId: t.id, studentId: student.user.id, status: "JOINED", joinedAt: new Date() } });
    const res = await api.get(`${S}/problems/${p1.id}?testId=${t.id}`).set("Cookie", student.cookie);
    expect(res.body.problem.languages).toEqual(["PYTHON", "JAVA"]);
    expect(res.body.problem.starterCode.map((s: { language: string }) => s.language).sort()).toEqual(["JAVA", "PYTHON"]);
  });

  it("denies unpublished, unassigned, not-yet-open and not-joined problems with 404", async () => {
    const { teacher, student, p1, p2 } = await world();
    const draft = await makeProblem(teacher.id, { title: "Draft" });
    const upcoming = await makeTest(teacher.id, [p2.id], { startsInMin: 30 });
    await prisma.testAssignment.create({ data: { testId: upcoming.id, studentId: student.user.id, status: "JOINED", joinedAt: new Date() } });
    const assignedOnly = await makeTest(teacher.id, [p1.id]);
    await prisma.testAssignment.create({ data: { testId: assignedOnly.id, studentId: student.user.id } });
    for (const id of [draft.id, p1.id, p2.id]) {
      const r = await api.get(`${S}/problems/${id}`).set("Cookie", student.cookie);
      expect(r.status, id).toBe(404);
      expect(r.body.error.message).toBe("Problem not found");
    }
    expect((await api.get(`${S}/problems`).set("Cookie", student.cookie)).body.items).toEqual([]);
  });

  it("practice problems are visible to every student; archiving removes them", async () => {
    const { teacher, student } = await world();
    const practice = await makeProblem(teacher.id, { status: "PUBLISHED", practice: true, title: "Warm-up" });
    const lib = await api.get(`${S}/problems`).set("Cookie", student.cookie);
    expect(lib.body.items.map((p: { title: string }) => p.title)).toEqual(["Warm-up"]);
    assertNoSecrets(lib.body, "library");
    expect((await api.get(`${S}/problems/${practice.id}`).set("Cookie", student.cookie)).status).toBe(200);
    await prisma.problem.update({ where: { id: practice.id }, data: { status: "ARCHIVED", practiceEnabled: false } });
    expect((await api.get(`${S}/problems/${practice.id}`).set("Cookie", student.cookie)).status).toBe(404);
  });

  it("teachers and admins can't use student endpoints; students can't use teacher ones", async () => {
    const { teacher, student, p1 } = await world();
    const teacherLogin = await loginAs(api, "TEACHER");
    expect((await api.get(`${S}/tests`).set("Cookie", teacherLogin.cookie)).status).toBe(403);
    expect((await api.get(`/api/v1/teacher/problems/${p1.id}`).set("Cookie", student.cookie)).status).toBe(403);
    expect((await api.get(`/api/v1/teacher/problems/${p1.id}/test-cases`).set("Cookie", student.cookie)).status).toBe(403);
    expect((await api.get(`${S}/problems/${p1.id}`)).status).toBe(401);
    void teacher;
  });
});
