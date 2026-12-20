import { Router, type Request } from "express";
import rateLimit from "express-rate-limit";
import { Prisma } from "@prisma/client";
import { personalDeadline } from "@vn/execution";
import { IDEMPOTENCY_HEADER, runCodeSchema, submissionListQuerySchema, submitCodeSchema } from "@vn/shared";
import { env } from "../../config/env";
import { validateBody } from "../../middleware/validate";
import { prisma } from "../../lib/prisma";
import { audit } from "../../lib/audit";
import { AppError, badRequest, notFound } from "../../lib/errors";
import { isLanguageUsable } from "../execution/execution.adapter";
import { enqueue, QueueUnavailableError, removeIfWaiting, waitingCount } from "../execution/queue";
import { windowState } from "../tests/tests.service";
import { resolveContext } from "./access";
import { toStudentRun, toStudentSubmissionDetail, toStudentSubmissionSummary } from "./serializers";

const sid = (req: Request) => req.auth!.userId;
const perUser = (limit: number, what: string) => rateLimit({
  windowMs: 60_000, limit, standardHeaders: "draft-7", legacyHeaders: false,
  keyGenerator: (req) => `${what}:${req.auth?.userId ?? req.ip}`,
  skip: () => env.NODE_ENV === "test" && process.env.TEST_EXEC_RATE_LIMIT !== "1",
  message: { error: { code: "RATE_LIMITED", message: `Too many ${what} requests. Wait a minute and try again.` } },
});

/** Engine + queue + per-student backpressure checks shared by runs and submissions. */
async function assertCanQueue(studentId: string, language: string, kind: "run" | "submission") {
  const flag = await prisma.platformSetting.findUnique({ where: { key: "execution.enabled" } });
  if (flag && flag.value === false) throw new AppError(503, "EXECUTION_DISABLED", "Code execution is turned off by the administrator right now.");
  if (!isLanguageUsable(language)) throw new AppError(503, "EXECUTION_UNAVAILABLE", "Code execution is unavailable right now. Nothing was recorded; please try again shortly.");
  const pending = kind === "run"
    ? await prisma.codeRun.count({ where: { studentId, status: { in: ["QUEUED", "RUNNING"] } } })
    : await prisma.submission.count({ where: { studentId, status: { in: ["QUEUED", "RUNNING"] } } });
  if (pending >= env.MAX_PENDING_PER_STUDENT) throw new AppError(429, "TOO_MANY_PENDING", `You already have ${pending} ${kind === "run" ? "runs" : "submissions"} waiting. Wait for them to finish.`);
  try { if ((await waitingCount()) >= env.EXECUTION_QUEUE_MAX) throw new AppError(503, "QUEUE_FULL", "The judge is very busy. Please try again in a minute."); }
  catch (e) { if (e instanceof AppError) throw e; throw new AppError(503, "QUEUE_UNAVAILABLE", "The execution queue is unavailable. Nothing was recorded; please try again shortly."); }
}

export function studentExecutionRouter() {
  const r = Router();

  // ---------- Run code (custom input, never graded) ----------
  r.post("/runs", perUser(env.RUN_RATE_PER_MIN, "run"), validateBody(runCodeSchema), async (req, res, next) => {
    try {
      const { language, sourceCode, stdin, problemId, testId } = req.body;
      if (testId && !problemId) throw badRequest("testId requires problemId");
      if (problemId) {
        const ctx = await resolveContext(sid(req), problemId, testId, "run");
        if (!ctx.languages.includes(language)) throw badRequest("This language isn't allowed for this problem");
      }
      await assertCanQueue(sid(req), language, "run");
      const run = await prisma.codeRun.create({ data: { studentId: sid(req), problemId: problemId ?? null, language, sourceCode, stdin } });
      try { await enqueue({ kind: "run", runId: run.id }); }
      catch (e) {
        if (!(e instanceof QueueUnavailableError)) throw e;
        await prisma.codeRun.update({ where: { id: run.id }, data: { status: "INTERNAL_ERROR", stderr: "The execution queue is unavailable.", completedAt: new Date() } });
        throw new AppError(503, "QUEUE_UNAVAILABLE", "The execution queue is unavailable. Please try again shortly.");
      }
      res.status(202).json({ run: toStudentRun(run) });
    } catch (e) { next(e); }
  });

  r.get("/runs/:id", async (req, res, next) => {
    try {
      const run = await prisma.codeRun.findUnique({ where: { id: req.params.id } });
      if (!run || run.studentId !== sid(req)) throw notFound("Run not found");
      res.json({ run: toStudentRun(run) });
    } catch (e) { next(e); }
  });

  /** Cancel a run that hasn't started executing. */
  r.delete("/runs/:id", async (req, res, next) => {
    try {
      const run = await prisma.codeRun.findUnique({ where: { id: req.params.id } });
      if (!run || run.studentId !== sid(req)) throw notFound("Run not found");
      if (run.status !== "QUEUED") throw new AppError(409, "NOT_CANCELLABLE", run.status === "RUNNING" ? "The run is already executing." : "The run has already finished.");
      const removed = await removeIfWaiting({ kind: "run", runId: run.id }).catch(() => false);
      const upd = await prisma.codeRun.updateMany({ where: { id: run.id, status: "QUEUED" }, data: { status: "CANCELLED", completedAt: new Date() } });
      if (!upd.count && !removed) throw new AppError(409, "NOT_CANCELLABLE", "The run has already started.");
      res.json({ run: toStudentRun(await prisma.codeRun.findUniqueOrThrow({ where: { id: run.id } })) });
    } catch (e) { next(e); }
  });

  // ---------- Graded submissions ----------
  r.post("/submissions", perUser(env.SUBMIT_RATE_PER_MIN, "submission"), validateBody(submitCodeSchema), async (req, res, next) => {
    try {
      const studentId = sid(req);
      const key = req.get(IDEMPOTENCY_HEADER);
      if (key !== undefined && !/^[A-Za-z0-9_-]{8,64}$/.test(key)) throw badRequest("Idempotency-Key must be 8–64 characters of letters, digits, - or _");
      if (key) {
        const existing = await prisma.submission.findUnique({ where: { studentId_clientKey: { studentId, clientKey: key } } });
        if (existing) return res.status(200).json({ submission: toStudentSubmissionSummary(existing), duplicate: true });
      }
      const { problemId, testId, language, sourceCode } = req.body;
      const ctx = await resolveContext(studentId, problemId, testId, "submit");
      if (!ctx.languages.includes(language)) throw badRequest("This language isn't allowed here", [{ path: "language", message: "Not allowed for this problem/test" }]);
      await assertCanQueue(studentId, language, "submission");
      const totalMarks = ctx.testProblem?.marks ?? ctx.problem.marks;

      let sub;
      try {
        sub = await prisma.$transaction(async (tx) => {
          // Serialise submissions of the same attempt (or practice student) so limits and numbering can't race.
          if (ctx.attempt) await tx.$queryRaw`SELECT id FROM test_attempts WHERE id = ${ctx.attempt.id} FOR UPDATE`;
          else await tx.$queryRaw`SELECT id FROM users WHERE id = ${studentId} FOR UPDATE`;
          if (ctx.attempt) {
            // Re-check the deadline inside the lock with fresh server time.
            const fresh = await tx.testAttempt.findUniqueOrThrow({ where: { id: ctx.attempt.id } });
            if (fresh.status !== "IN_PROGRESS" || new Date() >= fresh.deadlineAt) throw new AppError(409, "DEADLINE_PASSED", "Your time for this test is over.");
          }
          const scope = { studentId, problemId, testAttemptId: ctx.attempt?.id ?? null, testId: ctx.test?.id ?? null };
          const all = await tx.submission.count({ where: scope });
          if (ctx.test?.maxSubmissionsPerProblem) {
            // Internal errors and cancellations don't consume the limit.
            const used = await tx.submission.count({ where: { ...scope, status: { notIn: ["INTERNAL_ERROR", "CANCELLED"] } } });
            if (used >= ctx.test.maxSubmissionsPerProblem) throw new AppError(409, "SUBMISSION_LIMIT", `You've used all ${ctx.test.maxSubmissionsPerProblem} submissions for this problem.`);
          }
          return tx.submission.create({ data: { ...scope, clientKey: key ?? null, attemptNumber: all + 1, language, sourceCode, totalMarks } });
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && key) {
          const existing = await prisma.submission.findUniqueOrThrow({ where: { studentId_clientKey: { studentId, clientKey: key } } });
          return res.status(200).json({ submission: toStudentSubmissionSummary(existing), duplicate: true });
        }
        throw e;
      }
      try { await enqueue({ kind: "submission", submissionId: sub.id }); }
      catch (e) {
        if (!(e instanceof QueueUnavailableError)) throw e;
        await prisma.submission.update({ where: { id: sub.id }, data: { status: "INTERNAL_ERROR", errorMessage: "The execution queue was unavailable. This doesn't count; please submit again.", completedAt: new Date() } });
        throw new AppError(503, "QUEUE_UNAVAILABLE", "The execution queue is unavailable. Your submission wasn't counted; please try again.");
      }
      await audit({ actorId: studentId, action: "submission.create", entity: "Submission", entityId: sub.id, metadata: { problemId, testId: testId ?? null, language }, ipAddress: req.ip });
      res.status(202).json({ submission: toStudentSubmissionSummary(sub) });
    } catch (e) { next(e); }
  });

  r.get("/submissions", async (req, res, next) => {
    try {
      const q = submissionListQuerySchema.parse(req.query);
      const where = { studentId: sid(req), ...(q.problemId ? { problemId: q.problemId } : {}), ...(q.testId ? { testId: q.testId } : {}) };
      const [items, total] = await prisma.$transaction([
        prisma.submission.findMany({ where, orderBy: { submittedAt: "desc" }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
        prisma.submission.count({ where }),
      ]);
      res.json({ items: items.map(toStudentSubmissionSummary), total, page: q.page, pageSize: q.pageSize });
    } catch (e) { next(e); }
  });

  /** Graded submissions per UTC day for the last `weeks` weeks (dashboard activity grid). */
  r.get("/activity", async (req, res, next) => {
    try {
      const weeks = Math.min(52, Math.max(1, Number(req.query.weeks) || 18));
      const since = new Date(Date.now() - weeks * 7 * 86_400_000);
      const rows = await prisma.$queryRaw<{ day: Date; count: bigint; accepted: bigint }[]>`
        SELECT date_trunc('day', "submittedAt" AT TIME ZONE 'UTC') AS day, COUNT(*) AS count, COUNT(*) FILTER (WHERE status = 'ACCEPTED') AS accepted
        FROM submissions WHERE "studentId" = ${sid(req)} AND "submittedAt" >= ${since} GROUP BY 1 ORDER BY 1`;
      res.json({ since, days: rows.map((r) => ({ date: new Date(r.day).toISOString().slice(0, 10), count: Number(r.count), accepted: Number(r.accepted) })) });
    } catch (e) { next(e); }
  });

  r.get("/submissions/:id", async (req, res, next) => {
    try {
      const s = await prisma.submission.findUnique({ where: { id: req.params.id }, include: { results: true } });
      if (!s || s.studentId !== sid(req)) throw notFound("Submission not found"); // other students' submissions don't exist for you
      // Only public cases are fetched to show their (already public) input/expected output.
      const ids = s.results.filter((x) => !x.isHidden && x.testCaseId).map((x) => x.testCaseId!);
      const pcs = ids.length ? await prisma.testCase.findMany({ where: { id: { in: ids }, isHidden: false }, select: { id: true, input: true, expectedOutput: true, description: true } }) : [];
      res.json({ submission: toStudentSubmissionDetail(s, new Map(pcs.map((c) => [c.id, c]))) });
    } catch (e) { next(e); }
  });

  // ---------- Test attempts (server-side timer) ----------
  async function attemptView(testId: string, studentId: string) {
    const a = await prisma.testAssignment.findUnique({ where: { testId_studentId: { testId, studentId } }, include: { test: { include: { problems: true } }, attempt: { include: { problemScores: true } } } });
    if (!a || !["PUBLISHED", "ARCHIVED"].includes(a.test.status) || (a.test.status === "ARCHIVED" && a.status !== "JOINED")) throw notFound("Test not found");
    const now = new Date();
    const at = a.attempt;
    const totalMarks = a.test.problems.reduce((s, p) => s + p.marks, 0);
    return {
      a, serverTime: now,
      attempt: at ? {
        id: at.id, startedAt: at.startedAt, deadlineAt: at.deadlineAt, completedAt: at.completedAt,
        status: at.status === "IN_PROGRESS" && now >= at.deadlineAt ? "EXPIRED" : at.status,
        remainingMs: Math.max(0, at.deadlineAt.getTime() - now.getTime()),
        totalScore: Math.round(at.problemScores.reduce((s, p) => s + Number(p.score), 0) * 100) / 100, totalMarks,
        problems: a.test.problems.map((tp) => {
          const ps = at.problemScores.find((x) => x.problemId === tp.problemId);
          return { problemId: tp.problemId, marks: tp.marks, score: ps ? Number(ps.score) : 0, gradedSubmissions: ps?.gradedSubmissions ?? 0, wrongAttempts: ps?.wrongAttempts ?? 0 };
        }),
        maxSubmissionsPerProblem: a.test.maxSubmissionsPerProblem,
      } : null,
    };
  }

  r.get("/tests/:id/attempt", async (req, res, next) => {
    try { const v = await attemptView(req.params.id, sid(req)); res.json({ attempt: v.attempt, serverTime: v.serverTime }); } catch (e) { next(e); }
  });

  /** Start, or resume after a refresh: the deadline is fixed at the first start and never reset. */
  r.post("/tests/:id/attempt", async (req, res, next) => {
    try {
      const v = await attemptView(req.params.id, sid(req));
      if (v.attempt) return res.json({ attempt: v.attempt, serverTime: v.serverTime, resumed: true });
      const t = v.a.test;
      if (v.a.status !== "JOINED") throw new AppError(409, "NOT_JOINED", "Join the test first.");
      if (t.status !== "PUBLISHED" || windowState(t) !== "OPEN") throw new AppError(409, "TEST_NOT_OPEN", "This test isn't open.");
      const now = new Date();
      try {
        await prisma.testAttempt.create({ data: { testAssignmentId: v.a.id, startedAt: now, deadlineAt: personalDeadline(now, t.durationMinutes, t.endsAt) } });
      } catch (e) { if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e; } // concurrent start → resume
      await audit({ actorId: sid(req), action: "test.attempt_start", entity: "Test", entityId: t.id, ipAddress: req.ip });
      const fresh = await attemptView(req.params.id, sid(req));
      res.status(201).json({ attempt: fresh.attempt, serverTime: fresh.serverTime, resumed: false });
    } catch (e) { next(e); }
  });

  r.post("/tests/:id/attempt/finish", async (req, res, next) => {
    try {
      const v = await attemptView(req.params.id, sid(req));
      if (!v.attempt) throw new AppError(409, "ATTEMPT_REQUIRED", "You haven't started this test.");
      await prisma.testAttempt.updateMany({ where: { id: v.attempt.id, status: "IN_PROGRESS" }, data: { status: "COMPLETED", completedAt: new Date() } });
      await audit({ actorId: sid(req), action: "test.attempt_finish", entity: "Test", entityId: req.params.id, ipAddress: req.ip });
      const fresh = await attemptView(req.params.id, sid(req));
      res.json({ attempt: fresh.attempt, serverTime: fresh.serverTime });
    } catch (e) { next(e); }
  });

  return r;
}
