import { problemScore } from "@vn/execution";
import type { Tx } from "./db";

const COUNTED = ["ACCEPTED", "WRONG_ANSWER", "COMPILATION_ERROR", "RUNTIME_ERROR", "TIME_LIMIT_EXCEEDED", "MEMORY_LIMIT_EXCEEDED", "OUTPUT_LIMIT_EXCEEDED"] as const;

/**
 * Recomputes the counted score for (attempt, problem) from ALL graded submissions, inside the caller's transaction,
 * after locking the attempt row. Recomputing from scratch (never incrementing) makes duplicate jobs and concurrent
 * completions harmless.
 */
export async function recomputeTestProblemScore(tx: Tx, testAttemptId: string, problemId: string) {
  await tx.$queryRaw`SELECT id FROM test_attempts WHERE id = ${testAttemptId} FOR UPDATE`;
  const attempt = await tx.testAttempt.findUniqueOrThrow({ where: { id: testAttemptId }, include: { testAssignment: { include: { test: { include: { problems: { where: { problemId } } } } } } } });
  const test = attempt.testAssignment.test;
  const marks = test.problems[0]?.marks ?? 0;
  const subs = await tx.submission.findMany({ where: { testAttemptId, problemId, status: { in: [...COUNTED] } }, orderBy: { attemptNumber: "asc" } });
  const result = problemScore(
    subs.map((s) => ({ id: s.id, attemptNumber: s.attemptNumber, rawScore: Number(s.rawScore ?? 0), accepted: s.status === "ACCEPTED", compilationError: s.status === "COMPILATION_ERROR" })),
    marks, test.submissionPolicy, test.wrongAttemptPenalty,
  );
  for (const p of result.perSubmission) {
    await tx.submission.update({ where: { id: p.id }, data: { score: p.score, penaltyPercent: p.previousWrong * test.wrongAttemptPenalty } });
  }
  await tx.testProblemScore.upsert({
    where: { testAttemptId_problemId: { testAttemptId, problemId } },
    create: { testAttemptId, problemId, score: result.score, totalMarks: marks, countedSubmissionId: result.countedSubmissionId, gradedSubmissions: result.graded, wrongAttempts: result.wrongAttempts },
    update: { score: result.score, totalMarks: marks, countedSubmissionId: result.countedSubmissionId, gradedSubmissions: result.graded, wrongAttempts: result.wrongAttempts },
  });
  return result;
}
