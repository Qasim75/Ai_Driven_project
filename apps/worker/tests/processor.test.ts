/**
 * Worker processor tests against the real Postgres test DB and the Judge0 TEST DOUBLE (no real code execution).
 * Focus: idempotency, crash recovery, concurrency of score recomputation, final-failure handling and the sweeper.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pino from "pino";
import { DEFAULT_LANGUAGES, Judge0Client, Judge0ExecutionEngine, TransientExecutionError } from "@vn/execution";
import { startFakeJudge0, type FakeJudge0 } from "../../../packages/execution/testing/fake-judge0";
import { makePrisma } from "../src/db";
import { handleFinalFailure, processJob, processSubmission, sweep, type Deps } from "../src/processor";

// Never DATABASE_URL: importing @prisma/client loads apps/api/.env (the DEV database) into process.env.
// These tests delete every row, so they only run against a database whose name ends in "_test".
const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://judge:judge_dev_pw@localhost:5432/judge_test";
if (!new URL(TEST_DB).pathname.endsWith("_test")) throw new Error(`Refusing to run destructive tests against ${new URL(TEST_DB).pathname}: database name must end in _test`);
const prisma = makePrisma(TEST_DB);
let fake: FakeJudge0;
let d: Deps;

async function reset() {
  await prisma.testProblemScore.deleteMany(); await prisma.submission.deleteMany(); await prisma.testAttempt.deleteMany(); await prisma.codeRun.deleteMany();
  await prisma.testAssignment.deleteMany(); await prisma.testProblem.deleteMany(); await prisma.test.deleteMany(); await prisma.problem.deleteMany();
  await prisma.auditLog.deleteMany(); await prisma.authToken.deleteMany(); await prisma.session.deleteMany(); await prisma.user.deleteMany();
}
async function fixture() {
  const role = await prisma.role.upsert({ where: { name: "TEACHER" }, update: {}, create: { name: "TEACHER", description: "t" } });
  const srole = await prisma.role.upsert({ where: { name: "STUDENT" }, update: {}, create: { name: "STUDENT", description: "s" } });
  const teacher = await prisma.user.create({ data: { email: `t${Math.random()}@x.dev`, name: "T", roleId: role.id } });
  const student = await prisma.user.create({ data: { email: `s${Math.random()}@x.dev`, name: "S", roleId: srole.id } });
  const problem = await prisma.problem.create({ data: {
    title: "Echo", slug: `echo-${Math.random().toString(36).slice(2)}`, statement: "s", inputFormat: "", outputFormat: "", constraints: "", marks: 100, authorId: teacher.id, status: "PUBLISHED",
    testCases: { create: [{ input: "a", expectedOutput: "a", isHidden: false, order: 0 }, { input: "b", expectedOutput: "b", isHidden: true, order: 1, weight: 3 }] },
    referenceSolutions: { create: [{ language: "PYTHON", sourceCode: "@echo", createdById: teacher.id, validationStatus: "RUNNING" }] },
  } });
  const now = Date.now();
  const test = await prisma.test.create({ data: { title: "T", startsAt: new Date(now - 60_000), endsAt: new Date(now + 3_600_000), durationMinutes: 60, status: "PUBLISHED", createdById: teacher.id, accessCode: Math.random().toString(36).slice(2, 10), problems: { create: [{ problemId: problem.id, order: 0, marks: 40 }] } } });
  const assignment = await prisma.testAssignment.create({ data: { testId: test.id, studentId: student.id, status: "JOINED" } });
  const attempt = await prisma.testAttempt.create({ data: { testAssignmentId: assignment.id, startedAt: new Date(), deadlineAt: new Date(now + 3_600_000) } });
  const sub = (n: number, sourceCode: string) => prisma.submission.create({ data: { studentId: student.id, problemId: problem.id, testId: test.id, testAttemptId: attempt.id, attemptNumber: n, language: "PYTHON", sourceCode, totalMarks: 40 } });
  return { teacher, student, problem, test, attempt, sub };
}

beforeAll(async () => {
  fake = await startFakeJudge0();
  const engine = new Judge0ExecutionEngine({ client: new Judge0Client({ baseUrl: fake.url, pollIntervalMs: 10 }), languages: DEFAULT_LANGUAGES });
  await engine.checkHealth();
  d = { prisma, engine, log: pino({ level: "silent" }) };
});
afterAll(async () => { await fake.close(); await prisma.$disconnect(); });
beforeEach(async () => { await reset(); fake.received.length = 0; fake.mode = {}; });

describe("worker processor", () => {
  it("processes a submission once; a duplicate job is a no-op", async () => {
    const f = await fixture();
    const s = await f.sub(1, "@echo");
    await processJob(d, { kind: "submission", submissionId: s.id });
    await processJob(d, { kind: "submission", submissionId: s.id });
    expect(fake.received).toHaveLength(2);
    expect(await prisma.submissionResult.count({ where: { submissionId: s.id } })).toBe(2);
    const done = await prisma.submission.findUniqueOrThrow({ where: { id: s.id } });
    expect(done.status).toBe("ACCEPTED");
    expect(Number(done.score)).toBe(40);
  });

  it("re-processes a submission left RUNNING by a crashed worker", async () => {
    const f = await fixture();
    const s = await f.sub(1, "@echo");
    await prisma.submission.update({ where: { id: s.id }, data: { status: "RUNNING" } });
    await processSubmission(d, s.id);
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("ACCEPTED");
  });

  it("concurrent completions on one attempt produce a consistent score (row lock + recompute)", async () => {
    const f = await fixture();
    const subs = await Promise.all([f.sub(1, "@print a"), f.sub(2, "@echo"), f.sub(3, "@wrong")]);
    await Promise.all(subs.map((s) => processSubmission(d, s.id)));
    const ps = await prisma.testProblemScore.findUniqueOrThrow({ where: { testAttemptId_problemId: { testAttemptId: f.attempt.id, problemId: f.problem.id } } });
    expect(Number(ps.score)).toBe(40); // BEST
    expect(ps.gradedSubmissions).toBe(3);
    expect(ps.countedSubmissionId).toBe(subs[1]!.id);
    // stdout is stored for public cases only
    expect(await prisma.submissionResult.count({ where: { isHidden: true, stdoutPreview: { not: null } } })).toBe(0);
  });

  it("validation writes PASSED + history only while still RUNNING", async () => {
    const f = await fixture();
    await processJob(d, { kind: "validate", problemId: f.problem.id, triggeredById: f.teacher.id });
    const ref = await prisma.referenceSolution.findFirstOrThrow({ where: { problemId: f.problem.id } });
    expect(ref.validationStatus).toBe("PASSED");
    expect(await prisma.referenceValidation.count({ where: { referenceSolutionId: ref.id } })).toBe(1);
    // A reference edited while validation ran (reset to PENDING) is not overwritten.
    await prisma.referenceSolution.update({ where: { id: ref.id }, data: { validationStatus: "RUNNING" } });
    const r2 = await prisma.referenceSolution.findUniqueOrThrow({ where: { id: ref.id } });
    await prisma.referenceSolution.update({ where: { id: ref.id }, data: { validationStatus: "PENDING", sourceCode: "@wrong" } });
    await processJob(d, { kind: "validate", problemId: f.problem.id, triggeredById: null });
    expect((await prisma.referenceSolution.findUniqueOrThrow({ where: { id: r2.id } })).validationStatus).toBe("PENDING");
  });

  it("final failure: submissions → INTERNAL_ERROR, validations → PENDING (never passed)", async () => {
    const f = await fixture();
    const s = await f.sub(1, "@echo");
    await handleFinalFailure(d, { kind: "submission", submissionId: s.id }, new TransientExecutionError("Judge0 unreachable"));
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("INTERNAL_ERROR");
    await handleFinalFailure(d, { kind: "validate", problemId: f.problem.id, triggeredById: null }, new TransientExecutionError("down"));
    expect((await prisma.referenceSolution.findFirstOrThrow({ where: { problemId: f.problem.id } })).validationStatus).toBe("PENDING");
  });

  it("throws a transient error when Judge0 is down (so BullMQ retries)", async () => {
    const f = await fixture();
    const s = await f.sub(1, "@echo");
    fake.mode.down = true;
    await expect(processSubmission(d, s.id)).rejects.toBeInstanceOf(TransientExecutionError);
  });

  it("sweeper times out stuck work and purges old runs", async () => {
    const f = await fixture();
    const s = await f.sub(1, "@echo");
    await prisma.submission.update({ where: { id: s.id }, data: { submittedAt: new Date(Date.now() - 3_600_000) } });
    await prisma.codeRun.create({ data: { studentId: f.student.id, language: "PYTHON", sourceCode: "x", status: "ACCEPTED", createdAt: new Date(Date.now() - 10 * 86_400_000) } });
    const r = await sweep(d, { stuckAfterSec: 600, runRetentionDays: 7 });
    expect(r).toMatchObject({ stuckSubmissions: 1, purgedRuns: 1 });
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("INTERNAL_ERROR");
  });
});
