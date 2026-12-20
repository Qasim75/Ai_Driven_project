import { isTransient, rawScore, summarizeReference, type CaseVerdict, type ExecutionJob, type Judge0ExecutionEngine } from "@vn/execution";
import type { Db } from "./db";
import type { Logger } from "./logger";
import { recomputeTestProblemScore } from "./grading";

export interface Deps { prisma: Db; engine: Judge0ExecutionEngine; log: Logger }

const DEFAULT_LIMITS = { timeLimitMs: 2000, memoryLimitMb: 256, maxOutputKb: 64 };
const PREVIEW = 2000;
const clip = (s: string | null | undefined, n: number) => (s ? (s.length > n ? `${s.slice(0, n)}\n…[truncated]` : s) : null);
/** Most significant failure decides the overall verdict when not everything passed. */
type FailureVerdict = "INTERNAL_ERROR" | "RUNTIME_ERROR" | "MEMORY_LIMIT_EXCEEDED" | "TIME_LIMIT_EXCEEDED" | "OUTPUT_LIMIT_EXCEEDED" | "WRONG_ANSWER";
const FAILURE_ORDER: FailureVerdict[] = ["INTERNAL_ERROR", "RUNTIME_ERROR", "MEMORY_LIMIT_EXCEEDED", "TIME_LIMIT_EXCEEDED", "OUTPUT_LIMIT_EXCEEDED", "WRONG_ANSWER"];
const SAFE_MESSAGE: Record<string, string> = {
  WRONG_ANSWER: "Wrong answer on at least one test case.", RUNTIME_ERROR: "Your program crashed on at least one test case.",
  TIME_LIMIT_EXCEEDED: "Time limit exceeded on at least one test case.", MEMORY_LIMIT_EXCEEDED: "Memory limit exceeded on at least one test case.",
  OUTPUT_LIMIT_EXCEEDED: "Output limit exceeded on at least one test case.", INTERNAL_ERROR: "The execution service failed on a test case. This submission doesn't count; please resubmit.",
};
export const UNAVAILABLE_MESSAGE = "The execution service is unavailable. This doesn't count as an attempt; please try again shortly.";

/** Claims a QUEUED (or RUNNING after a crash) record; terminal records are never re-executed. */
async function claim(prisma: Db, model: "submission" | "codeRun", id: string) {
  const now = new Date();
  const res = model === "submission"
    ? await prisma.submission.updateMany({ where: { id, status: { in: ["QUEUED", "RUNNING"] } }, data: { status: "RUNNING", startedAt: now } })
    : await prisma.codeRun.updateMany({ where: { id, status: { in: ["QUEUED", "RUNNING"] } }, data: { status: "RUNNING" } });
  return res.count === 1;
}

export async function processRun(d: Deps, runId: string) {
  if (!(await claim(d.prisma, "codeRun", runId))) { d.log.info({ runId }, "run already finished or cancelled; skipping"); return; }
  const run = await d.prisma.codeRun.findUniqueOrThrow({ where: { id: runId }, include: { problem: true } });
  const limits = run.problem ? { timeLimitMs: run.problem.timeLimitMs, memoryLimitMb: run.problem.memoryLimitMb, maxOutputKb: run.problem.maxOutputKb } : DEFAULT_LIMITS;
  const isCancelled = async () => (await d.prisma.codeRun.findUnique({ where: { id: runId }, select: { status: true } }))?.status === "CANCELLED";
  const r = await d.engine.runOnce(run.language, run.sourceCode, run.stdin, limits, isCancelled);
  await d.prisma.codeRun.updateMany({
    where: { id: runId, status: "RUNNING" },
    data: {
      status: r.verdict === "OK" ? "ACCEPTED" : r.verdict, stdout: r.stdout, stderr: r.stderr || null, compileOutput: r.compileOutput || null,
      executionTimeMs: r.timeMs, memoryKb: r.memoryKb, exitCode: r.exitCode, completedAt: new Date(),
    },
  });
  d.log.info({ runId, verdict: r.verdict, timeMs: r.timeMs }, "run finished");
}

export async function processSubmission(d: Deps, submissionId: string) {
  if (!(await claim(d.prisma, "submission", submissionId))) { d.log.info({ submissionId }, "submission already graded; skipping"); return; }
  const sub = await d.prisma.submission.findUniqueOrThrow({
    where: { id: submissionId },
    include: { problem: { include: { testCases: { orderBy: [{ order: "asc" }, { createdAt: "asc" }] } } }, test: true },
  });
  const p = sub.problem;
  const cases = p.testCases;
  const limits = { timeLimitMs: p.timeLimitMs, memoryLimitMb: p.memoryLimitMb, maxOutputKb: p.maxOutputKb };
  const run = await d.engine.runCases(sub.language, sub.sourceCode, cases.map((c) => ({ id: c.id, input: c.input, expectedOutput: c.expectedOutput })), limits, p.outputComparison, { stopOnFirstFailure: p.stopOnFirstFailure });

  const outcomes = cases.map((c, i) => ({ c, r: run.results[i]! }));
  const mode = sub.test ? sub.test.scoringMode : p.scoringMode;
  const raw = run.compileError ? 0 : rawScore(outcomes.map(({ c, r }) => ({ weight: c.weight, passed: r.verdict === "PASSED" })), sub.totalMarks, mode);
  const passedCount = outcomes.filter(({ r }) => r.verdict === "PASSED").length;
  const failed: CaseVerdict[] = outcomes.map(({ r }) => r.verdict).filter((v) => v !== "PASSED" && v !== "SKIPPED");
  const status: "COMPILATION_ERROR" | "ACCEPTED" | FailureVerdict = run.compileError ? "COMPILATION_ERROR" : passedCount === cases.length ? "ACCEPTED" : (FAILURE_ORDER.find((v) => failed.includes(v)) ?? "WRONG_ANSWER");
  const times = run.results.map((r) => r.timeMs ?? 0), mems = run.results.map((r) => r.memoryKb ?? 0);

  await d.prisma.$transaction(async (tx) => {
    // Guard against a concurrent duplicate finishing first.
    const current = await tx.submission.findUniqueOrThrow({ where: { id: submissionId }, select: { status: true } });
    if (current.status !== "RUNNING") return;
    await tx.submissionResult.deleteMany({ where: { submissionId } });
    await tx.submissionResult.createMany({
      data: outcomes.map(({ c, r }, i) => ({
        submissionId, testCaseId: c.id, ordinal: i + 1, isHidden: c.isHidden, weight: c.weight, status: r.verdict,
        executionTimeMs: r.timeMs, memoryKb: r.memoryKb, awardedWeight: r.verdict === "PASSED" ? c.weight : 0,
        // The student's output is kept only for PUBLIC cases; for hidden cases it could echo hidden input.
        stdoutPreview: c.isHidden ? null : clip(r.stdout, PREVIEW),
      })),
    });
    await tx.submission.update({
      where: { id: submissionId },
      data: {
        status, passedCount, totalCount: cases.length, rawScore: raw, score: raw, completedAt: new Date(),
        executionTimeMs: times.length ? Math.max(...times) : null, memoryKb: mems.length ? Math.max(...mems) : null,
        errorMessage: run.compileError ? clip(run.compileError, 8000) : status === "ACCEPTED" ? null : SAFE_MESSAGE[status] ?? null,
      },
    });
    if (sub.testAttemptId) await recomputeTestProblemScore(tx, sub.testAttemptId, sub.problemId);
  });
  d.log.info({ submissionId, status, passed: passedCount, total: cases.length }, "submission graded");
}

export async function processValidation(d: Deps, problemId: string, triggeredById: string | null) {
  const p = await d.prisma.problem.findUniqueOrThrow({ where: { id: problemId }, include: { testCases: { orderBy: [{ order: "asc" }, { createdAt: "asc" }] }, referenceSolutions: true } });
  const refs = p.referenceSolutions.filter((r) => p.enabledLanguages.includes(r.language));
  const limits = { timeLimitMs: p.timeLimitMs, memoryLimitMb: p.memoryLimitMb, maxOutputKb: p.maxOutputKb };
  const statuses: string[] = [];
  for (const ref of refs) {
    if (!d.engine.isLanguageUsable(ref.language)) {
      const message = `${ref.language} isn't available on the execution engine; validation stays pending.`;
      await d.prisma.referenceSolution.update({ where: { id: ref.id }, data: { validationStatus: "PENDING", validationMessage: message, validatedAt: null } });
      await d.prisma.referenceValidation.create({ data: { referenceSolutionId: ref.id, status: "PENDING", message, triggeredById } });
      statuses.push("PENDING");
      continue;
    }
    const run = await d.engine.runCases(ref.language, ref.sourceCode, p.testCases.map((c) => ({ id: c.id, input: c.input, expectedOutput: c.expectedOutput })), limits, p.outputComparison);
    const summary = summarizeReference(run, p.testCases.length);
    const details = p.testCases.map((c, i) => ({ order: i + 1, isHidden: c.isHidden, verdict: run.results[i]?.verdict ?? "SKIPPED", timeMs: run.results[i]?.timeMs ?? null, memoryKb: run.results[i]?.memoryKb ?? null }));
    const status = summary.passed ? "PASSED" : "FAILED";
    const passedCount = details.filter((x) => x.verdict === "PASSED").length;
    // Only write if nobody changed the reference/test cases meanwhile (a change resets it to PENDING).
    const updated = await d.prisma.referenceSolution.updateMany({ where: { id: ref.id, validationStatus: "RUNNING", updatedAt: ref.updatedAt }, data: { validationStatus: status, validationMessage: summary.message, validatedAt: new Date(), validationDetails: details } });
    if (updated.count === 0) { statuses.push("PENDING"); continue; }
    await d.prisma.referenceValidation.create({ data: { referenceSolutionId: ref.id, status, message: summary.message, passedCount, totalCount: details.length, details, triggeredById } });
    statuses.push(status);
  }
  if (refs.length && statuses.every((s) => s === "PASSED") && p.publishedWithPendingValidation) {
    await d.prisma.problem.update({ where: { id: problemId }, data: { publishedWithPendingValidation: false } });
  }
  d.log.info({ problemId, results: statuses }, "reference validation finished");
}

export async function processJob(d: Deps, job: ExecutionJob) {
  if (job.kind === "run") return processRun(d, job.runId);
  if (job.kind === "submission") return processSubmission(d, job.submissionId);
  return processValidation(d, job.problemId, job.triggeredById);
}

/**
 * Called when a job will not be retried (permanent error, or transient retries exhausted).
 * Leaves an honest, safe state: INTERNAL_ERROR for runs/submissions (not counted), PENDING for validations.
 */
export async function handleFinalFailure(d: Deps, job: ExecutionJob, err: unknown) {
  const message = isTransient(err) ? UNAVAILABLE_MESSAGE : (err as Error).message === "cancelled" ? "Cancelled" : "The execution service failed. This doesn't count as an attempt; please try again.";
  if (job.kind === "run") {
    await d.prisma.codeRun.updateMany({ where: { id: job.runId, status: { in: ["QUEUED", "RUNNING"] } }, data: { status: (err as Error).message === "cancelled" ? "CANCELLED" : "INTERNAL_ERROR", stderr: message, completedAt: new Date() } });
  } else if (job.kind === "submission") {
    await d.prisma.submission.updateMany({ where: { id: job.submissionId, status: { in: ["QUEUED", "RUNNING"] } }, data: { status: "INTERNAL_ERROR", errorMessage: message, completedAt: new Date() } });
  } else {
    await d.prisma.referenceSolution.updateMany({ where: { problemId: job.problemId, validationStatus: "RUNNING" }, data: { validationStatus: "PENDING", validationMessage: "Validation couldn't run (execution service unavailable). Try again later." } });
  }
  d.log.warn({ job: job.kind, transient: isTransient(err), error: (err as Error).message }, "job failed permanently");
}

/** Queue timeout + crash cleanup + run retention. Runs periodically. */
export async function sweep(d: Deps, opts: { stuckAfterSec: number; runRetentionDays: number }) {
  const stuck = new Date(Date.now() - opts.stuckAfterSec * 1000);
  const msg = "Timed out in the execution queue. This doesn't count as an attempt; please try again.";
  const s = await d.prisma.submission.updateMany({ where: { status: { in: ["QUEUED", "RUNNING"] }, submittedAt: { lt: stuck } }, data: { status: "INTERNAL_ERROR", errorMessage: msg, completedAt: new Date() } });
  const r = await d.prisma.codeRun.updateMany({ where: { status: { in: ["QUEUED", "RUNNING"] }, createdAt: { lt: stuck } }, data: { status: "INTERNAL_ERROR", stderr: msg, completedAt: new Date() } });
  const v = await d.prisma.referenceSolution.updateMany({ where: { validationStatus: "RUNNING", updatedAt: { lt: stuck } }, data: { validationStatus: "PENDING", validationMessage: "Validation timed out; try again." } });
  const purged = await d.prisma.codeRun.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - opts.runRetentionDays * 86_400_000) } } });
  if (s.count || r.count || v.count || purged.count) d.log.info({ stuckSubmissions: s.count, stuckRuns: r.count, stuckValidations: v.count, purgedRuns: purged.count }, "sweep");
  return { stuckSubmissions: s.count, stuckRuns: r.count, stuckValidations: v.count, purgedRuns: purged.count };
}
