/**
 * Module 4 integration tests: API → BullMQ/Redis → worker → Judge0 API → Postgres.
 * Judge0 is the fake HTTP test double (see exec-harness.ts); nothing here claims real code execution.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Language } from "@prisma/client";
import { client, loginAs, resetDb } from "./helpers";
import { startPipeline, waitFor, type Pipeline } from "./exec-harness";
import { assertNoSecrets, SECRETS } from "./m3-fixtures";
import { prisma } from "../src/lib/prisma";
import { resetExecutionEngine, setExecutionEngine } from "../src/modules/execution/execution.adapter";
import { getQueue } from "../src/modules/execution/queue";

const api = client();
let pipe: Pipeline;
const ALL: Language[] = ["PYTHON", "C", "CPP", "JAVA", "JAVASCRIPT"];

/** "Echo" problem: expected output = input. 2 public cases (weight 1), 8 hidden (weight 2, sentinel inputs) → total weight 18. */
async function echoProblem(authorId: string, o: { status?: "DRAFT" | "PUBLISHED"; practice?: boolean; ref?: string; pendingFlag?: boolean } = {}) {
  const slug = `echo-${Math.random().toString(36).slice(2, 8)}`;
  return prisma.problem.create({
    data: {
      title: `Echo ${slug}`, slug, statement: "Print the input exactly as given. Nothing more, nothing less.", inputFormat: "A line", outputFormat: "The same line",
      constraints: "Up to 100 chars", difficulty: "EASY", marks: 100, enabledLanguages: ALL, teacherNotes: SECRETS.notes,
      status: o.status ?? "PUBLISHED", practiceEnabled: o.practice ?? true, isShared: true, authorId, publishedAt: o.status === "DRAFT" ? null : new Date(),
      publishedWithPendingValidation: o.pendingFlag ?? false,
      testCases: { create: [
        { input: "hello", expectedOutput: "hello", isHidden: false, order: 0 },
        { input: "world", expectedOutput: "world", isHidden: false, order: 1 },
        ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ input: `${SECRETS.hidden}${i}`, expectedOutput: `${SECRETS.hidden}${i}`, isHidden: true, order: 2 + i, weight: 2, description: `${SECRETS.hiddenOut}${i}`, category: "EDGE" as const })),
      ] },
      starterCodes: { create: ALL.map((language) => ({ language, sourceCode: `# starter ${language}` })) },
      referenceSolutions: { create: [{ language: "PYTHON", sourceCode: o.ref ?? `@echo ${SECRETS.ref}`, createdById: authorId }] },
    },
  });
}

async function joinedTest(teacherId: string, studentId: string, problemId: string, o: { max?: number | null; penalty?: number; policy?: "BEST" | "LAST"; scoring?: "PARTIAL" | "ALL_OR_NOTHING" } = {}) {
  const now = Date.now();
  const t = await prisma.test.create({ data: {
    title: "Exec quiz", startsAt: new Date(now - 10 * 60_000), endsAt: new Date(now + 120 * 60_000), durationMinutes: 60, status: "PUBLISHED", createdById: teacherId,
    accessCode: Math.random().toString(36).slice(2, 10).toUpperCase(), maxSubmissionsPerProblem: o.max ?? null, wrongAttemptPenalty: o.penalty ?? 0,
    submissionPolicy: o.policy ?? "BEST", scoringMode: o.scoring ?? "PARTIAL", problems: { create: [{ problemId, order: 0, marks: 50 }] },
  } });
  await prisma.testAssignment.create({ data: { testId: t.id, studentId, status: "JOINED", joinedAt: new Date() } });
  return t;
}

const TERMINAL = (s: string) => !["QUEUED", "RUNNING"].includes(s);
async function finishedSubmission(cookie: string, id: string) {
  const r = await waitFor(() => api.get(`/api/v1/student/submissions/${id}`).set("Cookie", cookie), (r) => r.status === 200 && TERMINAL(r.body.submission.status));
  return r.body.submission;
}
async function submit(cookie: string, body: Record<string, unknown>, key?: string) {
  const req = api.post("/api/v1/student/submissions").set("Cookie", cookie);
  if (key) req.set("Idempotency-Key", key);
  return req.send({ language: "PYTHON", ...body });
}

beforeAll(async () => { pipe = await startPipeline(); });
afterAll(async () => { await pipe.stop(); });
beforeEach(async () => { await resetDb(); pipe.fake.mode = {}; pipe.fake.received.length = 0; await pipe.engine.checkHealth(); });

describe("Run code (custom input, not graded)", () => {
  it("runs through the queue and returns output, time and memory", async () => {
    const s = await loginAs(api, "STUDENT");
    const res = await api.post("/api/v1/student/runs").set("Cookie", s.cookie).send({ language: "PYTHON", sourceCode: "@sum", stdin: "2 3 4" });
    expect(res.status).toBe(202);
    expect(res.body.run.status).toBe("QUEUED");
    const done = await waitFor(() => api.get(`/api/v1/student/runs/${res.body.run.id}`).set("Cookie", s.cookie), (r) => TERMINAL(r.body.run.status));
    expect(done.body.run).toMatchObject({ status: "ACCEPTED", stdout: "9\n", stdin: "2 3 4" });
    expect(done.body.run.executionTimeMs).toBe(12);
    expect(await prisma.submission.count()).toBe(0); // never counts as a submission
  });

  it("reports compilation and runtime errors", async () => {
    const s = await loginAs(api, "STUDENT");
    const ce = await api.post("/api/v1/student/runs").set("Cookie", s.cookie).send({ language: "C", sourceCode: "@compile_error" });
    const re = await api.post("/api/v1/student/runs").set("Cookie", s.cookie).send({ language: "JAVA", sourceCode: "@runtime_error" });
    const c = await waitFor(() => api.get(`/api/v1/student/runs/${ce.body.run.id}`).set("Cookie", s.cookie), (r) => TERMINAL(r.body.run.status));
    const r2 = await waitFor(() => api.get(`/api/v1/student/runs/${re.body.run.id}`).set("Cookie", s.cookie), (r) => TERMINAL(r.body.run.status));
    expect(c.body.run.status).toBe("COMPILATION_ERROR");
    expect(c.body.run.compileOutput).toContain("error");
    expect(r2.body.run.status).toBe("RUNTIME_ERROR");
    expect(r2.body.run.stderr).toContain("ZeroDivisionError");
  });

  it("can cancel a queued run; the worker then skips it", async () => {
    const s = await loginAs(api, "STUDENT");
    await getQueue().pause(); // jobs stay waiting until resumed
    const res = await api.post("/api/v1/student/runs").set("Cookie", s.cookie).send({ language: "PYTHON", sourceCode: "@echo", stdin: "x" });
    const del = await api.del(`/api/v1/student/runs/${res.body.run.id}`).set("Cookie", s.cookie);
    await getQueue().resume();
    expect(del.status, JSON.stringify(del.body)).toBe(200);
    expect(del.body.run.status).toBe("CANCELLED");
    await new Promise((r) => setTimeout(r, 300));
    expect((await prisma.codeRun.findUniqueOrThrow({ where: { id: res.body.run.id } })).status).toBe("CANCELLED");
    expect(pipe.fake.received).toHaveLength(0);
  });

  it("other students can't see a run; runs on a problem need access", async () => {
    const t = await loginAs(api, "TEACHER");
    const a = await loginAs(api, "STUDENT");
    const b = await loginAs(api, "STUDENT");
    const res = await api.post("/api/v1/student/runs").set("Cookie", a.cookie).send({ language: "PYTHON", sourceCode: "@echo" });
    expect((await api.get(`/api/v1/student/runs/${res.body.run.id}`).set("Cookie", b.cookie)).status).toBe(404);
    const draft = await echoProblem(t.user.id, { status: "DRAFT" });
    expect((await api.post("/api/v1/student/runs").set("Cookie", a.cookie).send({ language: "PYTHON", sourceCode: "@echo", problemId: draft.id })).status).toBe(404);
  });

  it("limits pending runs per student and rejects oversized bodies", async () => {
    const s = await loginAs(api, "STUDENT");
    await getQueue().pause();
    try {
      for (let i = 0; i < 3; i++) expect((await api.post("/api/v1/student/runs").set("Cookie", s.cookie).send({ language: "PYTHON", sourceCode: "@echo" })).status).toBe(202);
      const fourth = await api.post("/api/v1/student/runs").set("Cookie", s.cookie).send({ language: "PYTHON", sourceCode: "@echo" });
      expect(fourth.status).toBe(429);
      expect(fourth.body.error.code).toBe("TOO_MANY_PENDING");
    } finally { await getQueue().resume(); }
    const huge = await api.post("/api/v1/student/runs").set("Cookie", s.cookie).send({ language: "PYTHON", sourceCode: "x".repeat(600_000) });
    expect(huge.status).toBe(413);
  });

  it("honours the admin kill switch (execution.enabled = false)", async () => {
    const s = await loginAs(api, "STUDENT");
    await prisma.platformSetting.upsert({ where: { key: "execution.enabled" }, update: { value: false }, create: { key: "execution.enabled", value: false } });
    const res = await api.post("/api/v1/student/runs").set("Cookie", s.cookie).send({ language: "PYTHON", sourceCode: "@echo" });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("EXECUTION_DISABLED");
  });

  it("validates input size and language", async () => {
    const s = await loginAs(api, "STUDENT");
    expect((await api.post("/api/v1/student/runs").set("Cookie", s.cookie).send({ language: "RUST", sourceCode: "x" })).status).toBe(400);
    expect((await api.post("/api/v1/student/runs").set("Cookie", s.cookie).send({ language: "PYTHON", sourceCode: "x", stdin: "a".repeat(70_000) })).status).toBe(400);
    expect((await api.post("/api/v1/student/runs").send({ language: "PYTHON", sourceCode: "x" })).status).toBe(401);
  });
});

describe("Graded submissions (practice)", () => {
  it("accepts a correct solution, scores it, and never exposes hidden data", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id);
    const res = await submit(s.cookie, { problemId: p.id, sourceCode: "@echo" });
    expect(res.status).toBe(202);
    assertNoSecrets(res.body, "submit response");
    const sub = await finishedSubmission(s.cookie, res.body.submission.id);
    expect(sub).toMatchObject({ status: "ACCEPTED", passedCount: 10, totalCount: 10, score: 100, totalMarks: 100 });
    assertNoSecrets(sub, "submission detail");
    const hidden = sub.results.filter((r: { hidden: boolean }) => r.hidden);
    expect(hidden).toHaveLength(8);
    for (const h of hidden) expect(Object.keys(h).sort()).toEqual(["executionTimeMs", "hidden", "memoryKb", "ordinal", "status"]);
    const pub = sub.results.find((r: { ordinal: number }) => r.ordinal === 1);
    expect(pub).toMatchObject({ input: "hello", expectedOutput: "hello", actualOutput: "hello", status: "PASSED" });
    // The hidden program output is not even stored.
    expect(await prisma.submissionResult.count({ where: { isHidden: true, stdoutPreview: { not: null } } })).toBe(0);
    // Expected outputs never go to Judge0: comparison happens in our code.
    for (const b of pipe.fake.received) expect(b.raw).not.toHaveProperty("expected_output");
    const list = await api.get(`/api/v1/student/submissions?problemId=${p.id}`).set("Cookie", s.cookie);
    expect(list.body.total).toBe(1);
    assertNoSecrets(list.body, "submission history");
  });

  it("scores partial credit by weight and reports the most significant failure", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id);
    const res = await submit(s.cookie, { problemId: p.id, sourceCode: "@print hello" }); // passes only public case 1 (weight 1 of 18)
    const sub = await finishedSubmission(s.cookie, res.body.submission.id);
    expect(sub).toMatchObject({ status: "WRONG_ANSWER", passedCount: 1, score: 5.56 }); // 100 × 1/18
    expect(sub.errorMessage).toBe("Wrong answer on at least one test case.");
    assertNoSecrets(sub, "partial detail");
  });

  it("compilation errors score 0 and show the compiler output", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id);
    const sub = await finishedSubmission(s.cookie, (await submit(s.cookie, { problemId: p.id, sourceCode: "@compile_error", language: "CPP" })).body.submission.id);
    expect(sub).toMatchObject({ status: "COMPILATION_ERROR", score: 0, passedCount: 0 });
    expect(sub.errorMessage).toContain("expected ';'");
  });

  it("TLE / MLE / OLE / runtime errors map to their verdicts", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id);
    for (const [code, status] of [["@tle", "TIME_LIMIT_EXCEEDED"], ["@mle", "MEMORY_LIMIT_EXCEEDED"], ["@ole", "OUTPUT_LIMIT_EXCEEDED"], ["@runtime_error", "RUNTIME_ERROR"]] as const) {
      const sub = await finishedSubmission(s.cookie, (await submit(s.cookie, { problemId: p.id, sourceCode: code })).body.submission.id);
      expect(sub.status, code).toBe(status);
      expect(sub.score).toBe(0);
      assertNoSecrets(sub, code);
    }
  });

  it("is idempotent with an Idempotency-Key", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id);
    const [a, b] = await Promise.all([submit(s.cookie, { problemId: p.id, sourceCode: "@echo" }, "key-abcdef-1"), submit(s.cookie, { problemId: p.id, sourceCode: "@echo" }, "key-abcdef-1")]);
    expect(a.body.submission.id).toBe(b.body.submission.id);
    expect(await prisma.submission.count()).toBe(1);
    await finishedSubmission(s.cookie, a.body.submission.id);
    const again = await submit(s.cookie, { problemId: p.id, sourceCode: "@echo" }, "key-abcdef-1");
    expect(again.status).toBe(200);
    expect(again.body.duplicate).toBe(true);
    expect(pipe.fake.received.length).toBe(10); // executed exactly once (10 cases)
  });

  it("refuses with 503 and records nothing when the engine is unavailable", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id);
    resetExecutionEngine();
    try {
      const res = await submit(s.cookie, { problemId: p.id, sourceCode: "@echo" });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe("EXECUTION_UNAVAILABLE");
      expect((await api.post("/api/v1/student/runs").set("Cookie", s.cookie).send({ language: "PYTHON", sourceCode: "@echo" })).status).toBe(503);
      expect(await prisma.submission.count()).toBe(0);
    } finally { setExecutionEngine(pipe.engine); }
  });

  it("marks a submission INTERNAL_ERROR (not counted) when Judge0 fails during grading, after retries", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id);
    const res = await submit(s.cookie, { problemId: p.id, sourceCode: "@echo" });
    pipe.fake.mode.error500 = true; // Judge0 starts failing after the API accepted the submission
    const sub = await waitFor(() => api.get(`/api/v1/student/submissions/${res.body.submission.id}`).set("Cookie", s.cookie), (r) => TERMINAL(r.body.submission.status), 18_000);
    expect(sub.body.submission.status).toBe("INTERNAL_ERROR");
    expect(sub.body.submission.errorMessage).toMatch(/doesn't count/);
    expect(sub.body.submission.score).toBeNull();
  }, 25_000);

  it("hides other students' submissions and unpublished problems", async () => {
    const t = await loginAs(api, "TEACHER");
    const a = await loginAs(api, "STUDENT");
    const b = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id);
    const res = await submit(a.cookie, { problemId: p.id, sourceCode: "@echo" });
    expect((await api.get(`/api/v1/student/submissions/${res.body.submission.id}`).set("Cookie", b.cookie)).status).toBe(404);
    const draft = await echoProblem(t.user.id, { status: "DRAFT" });
    expect((await submit(a.cookie, { problemId: draft.id, sourceCode: "@echo" })).status).toBe(404);
    const noPractice = await echoProblem(t.user.id, { practice: false });
    expect((await submit(a.cookie, { problemId: noPractice.id, sourceCode: "@echo" })).status).toBe(404);
    expect((await submit(t.cookie, { problemId: p.id, sourceCode: "@echo" })).status).toBe(403);
  });
});

describe("Timed tests: attempts, deadlines, limits, scoring", () => {
  it("requires a started attempt; the deadline survives refresh and is server-side", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id, { practice: false });
    const test = await joinedTest(t.user.id, s.user.id, p.id);
    expect((await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@echo" })).body.error.code).toBe("ATTEMPT_REQUIRED");
    const start = await api.post(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie);
    expect(start.status).toBe(201);
    const { attempt } = start.body;
    expect(new Date(attempt.deadlineAt).getTime() - new Date(attempt.startedAt).getTime()).toBe(60 * 60_000);
    const again = await api.post(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie);
    expect(again.body.resumed).toBe(true);
    expect(again.body.attempt.deadlineAt).toBe(attempt.deadlineAt);
    // Deadline passed (server time) → submissions rejected.
    await prisma.testAttempt.update({ where: { id: attempt.id }, data: { deadlineAt: new Date(Date.now() - 1000) } });
    const late = await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@echo" });
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe("DEADLINE_PASSED");
    expect((await api.get(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie)).body.attempt.status).toBe("EXPIRED");
  });

  it("caps the personal deadline at the test end", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id, { practice: false });
    const test = await joinedTest(t.user.id, s.user.id, p.id);
    const endsAt = new Date(Date.now() + 20 * 60_000);
    await prisma.test.update({ where: { id: test.id }, data: { endsAt } });
    const start = await api.post(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie);
    expect(new Date(start.body.attempt.deadlineAt).getTime()).toBe(endsAt.getTime());
  });

  it("applies penalties and BEST policy; scores land on the attempt", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id, { practice: false });
    const test = await joinedTest(t.user.id, s.user.id, p.id, { penalty: 10 });
    await api.post(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie);
    const w = await finishedSubmission(s.cookie, (await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@wrong" })).body.submission.id);
    expect(w).toMatchObject({ status: "WRONG_ANSWER", score: 0, totalMarks: 50 });
    const ce = await finishedSubmission(s.cookie, (await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@compile_error" })).body.submission.id);
    expect(ce.status).toBe("COMPILATION_ERROR"); // CE isn't a wrong attempt
    const ok = await finishedSubmission(s.cookie, (await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@echo" })).body.submission.id);
    expect(ok).toMatchObject({ status: "ACCEPTED", score: 45, penaltyPercent: 10, attemptNumber: 3 }); // 50 − 10% × 1 wrong
    const at = await api.get(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie);
    expect(at.body.attempt.totalScore).toBe(45);
    expect(at.body.attempt.problems[0]).toMatchObject({ score: 45, gradedSubmissions: 3, wrongAttempts: 1 });
    assertNoSecrets(at.body, "attempt");
  });

  it("LAST policy counts the latest graded submission", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id, { practice: false });
    const test = await joinedTest(t.user.id, s.user.id, p.id, { policy: "LAST" });
    await api.post(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie);
    await finishedSubmission(s.cookie, (await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@echo" })).body.submission.id);
    await finishedSubmission(s.cookie, (await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@print hello" })).body.submission.id);
    const at = await api.get(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie);
    expect(at.body.attempt.totalScore).toBe(2.78); // 50 × 1/18
  });

  it("ALL_OR_NOTHING gives 0 unless every case passes", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id, { practice: false });
    const test = await joinedTest(t.user.id, s.user.id, p.id, { scoring: "ALL_OR_NOTHING" });
    await api.post(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie);
    const sub = await finishedSubmission(s.cookie, (await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@print hello" })).body.submission.id);
    expect(sub.score).toBe(0);
  });

  it("enforces the per-problem submission limit (internal errors don't count)", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id, { practice: false });
    const test = await joinedTest(t.user.id, s.user.id, p.id, { max: 2 });
    const { body } = await api.post(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie);
    await prisma.submission.create({ data: { studentId: s.user.id, problemId: p.id, testId: test.id, testAttemptId: body.attempt.id, attemptNumber: 1, language: "PYTHON", sourceCode: "x", status: "INTERNAL_ERROR", totalMarks: 50 } });
    await finishedSubmission(s.cookie, (await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@wrong" })).body.submission.id);
    await finishedSubmission(s.cookie, (await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@wrong" })).body.submission.id);
    const third = await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@echo" });
    expect(third.status).toBe(409);
    expect(third.body.error.code).toBe("SUBMISSION_LIMIT");
  });

  it("rejects disallowed languages, unjoined students and finished attempts", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const other = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id, { practice: false });
    const test = await joinedTest(t.user.id, s.user.id, p.id);
    await prisma.test.update({ where: { id: test.id }, data: { allowedLanguages: ["PYTHON"] } });
    await api.post(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie);
    expect((await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@echo", language: "JAVA" })).status).toBe(400);
    expect((await submit(other.cookie, { problemId: p.id, testId: test.id, sourceCode: "@echo" })).status).toBe(404);
    expect((await api.post(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", other.cookie)).status).toBe(404);
    const fin = await api.post(`/api/v1/student/tests/${test.id}/attempt/finish`).set("Cookie", s.cookie);
    expect(fin.body.attempt.status).toBe("COMPLETED");
    expect((await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@echo" })).body.error.code).toBe("ATTEMPT_FINISHED");
  });

  it("teacher results: owner sees scores; another teacher can't", async () => {
    const t = await loginAs(api, "TEACHER");
    const t2 = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await echoProblem(t.user.id, { practice: false });
    const test = await joinedTest(t.user.id, s.user.id, p.id);
    await api.post(`/api/v1/student/tests/${test.id}/attempt`).set("Cookie", s.cookie);
    const sub = await finishedSubmission(s.cookie, (await submit(s.cookie, { problemId: p.id, testId: test.id, sourceCode: "@echo" })).body.submission.id);
    const res = await api.get(`/api/v1/teacher/tests/${test.id}/results`).set("Cookie", t.cookie);
    expect(res.status).toBe(200);
    expect(res.body.rows[0]).toMatchObject({ total: 50, submissions: 1 });
    expect((await api.get(`/api/v1/teacher/tests/${test.id}/results`).set("Cookie", t2.cookie)).status).toBe(404);
    const detail = await api.get(`/api/v1/teacher/submissions/${sub.id}`).set("Cookie", t.cookie);
    expect(detail.body.submission.results).toHaveLength(10);
    expect((await api.get(`/api/v1/teacher/submissions/${sub.id}`).set("Cookie", t2.cookie)).status).toBe(404);
    expect((await api.get(`/api/v1/teacher/submissions/${sub.id}`).set("Cookie", s.cookie)).status).toBe(403);
  });
});

describe("Reference validation through the engine", () => {
  const validate = (cookie: string, id: string) => api.post(`/api/v1/teacher/problems/${id}/reference-solutions/validate`).set("Cookie", cookie).send({});
  const refStatus = async (id: string) => (await prisma.referenceSolution.findFirstOrThrow({ where: { problemId: id } })).validationStatus;

  it("PASSED only after every case passes; history recorded; pending-publish flag cleared", async () => {
    const t = await loginAs(api, "TEACHER");
    const p = await echoProblem(t.user.id, { pendingFlag: true });
    const before = await api.get("/api/v1/teacher/problems?pendingValidation=true").set("Cookie", t.cookie);
    expect(before.body.items.map((x: { id: string }) => x.id)).toEqual([p.id]);
    const res = await validate(t.cookie, p.id);
    expect(res.status).toBe(202);
    expect(res.body.queued).toBe(true);
    expect(await refStatus(p.id)).toBe("RUNNING");
    await waitFor(() => refStatus(p.id), (s) => s !== "RUNNING");
    expect(await refStatus(p.id)).toBe("PASSED");
    expect((await prisma.problem.findUniqueOrThrow({ where: { id: p.id } })).publishedWithPendingValidation).toBe(false);
    const pendingList = await api.get("/api/v1/teacher/problems?pendingValidation=true").set("Cookie", t.cookie);
    expect(pendingList.body.items.map((x: { id: string }) => x.id)).not.toContain(p.id); // flag cleared → no longer listed
    const hist = await api.get(`/api/v1/teacher/problems/${p.id}/reference-solutions/validations`).set("Cookie", t.cookie);
    expect(hist.body.items[0]).toMatchObject({ status: "PASSED", passedCount: 10, totalCount: 10, language: "PYTHON" });
  });

  it("FAILED when the reference produces wrong output; strict gate blocks publishing", async () => {
    const t = await loginAs(api, "TEACHER");
    const p = await echoProblem(t.user.id, { status: "DRAFT", ref: "@wrong" });
    await validate(t.cookie, p.id);
    await waitFor(() => refStatus(p.id), (s) => s !== "RUNNING");
    expect(await refStatus(p.id)).toBe("FAILED");
    const pub = await api.post(`/api/v1/teacher/problems/${p.id}/publish`).set("Cookie", t.cookie).send({ acknowledgePendingValidation: true });
    expect(pub.status).toBe(400);
    expect(pub.body.error.code, JSON.stringify(pub.body)).toBe("VALIDATION_REQUIRED");
  });

  it("stays PENDING (never passed) when Judge0 is down; changes reset it to PENDING", async () => {
    const t = await loginAs(api, "TEACHER");
    const p = await echoProblem(t.user.id, { status: "DRAFT" });
    await validate(t.cookie, p.id);
    await waitFor(() => refStatus(p.id), (s) => s !== "RUNNING");
    expect(await refStatus(p.id)).toBe("PASSED");
    // Changing an execution setting invalidates the result.
    expect((await api.patch(`/api/v1/teacher/problems/${p.id}`).set("Cookie", t.cookie).send({ timeLimitMs: 1500 })).status).toBe(200);
    expect(await refStatus(p.id)).toBe("PENDING");
    pipe.fake.mode.error500 = true;
    await validate(t.cookie, p.id);
    await waitFor(() => refStatus(p.id), (s) => s !== "RUNNING", 18_000);
    expect(await refStatus(p.id)).toBe("PENDING");
  }, 25_000);

  it("publishing succeeds once validation passes", async () => {
    const t = await loginAs(api, "TEACHER");
    const p = await echoProblem(t.user.id, { status: "DRAFT" });
    await validate(t.cookie, p.id);
    await waitFor(() => refStatus(p.id), (s) => s !== "RUNNING");
    const pub = await api.post(`/api/v1/teacher/problems/${p.id}/publish`).set("Cookie", t.cookie).send({});
    expect(pub.status).toBe(200);
    expect(pub.body.problem.status).toBe("PUBLISHED");
  });
});
