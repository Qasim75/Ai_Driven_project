import type { CodeRun, Submission, SubmissionResult } from "@prisma/client";

/**
 * Student-facing serializers (allowlists). Hidden-case results expose only ordinal, verdict, time and memory:
 * never input, expected output, the program's output, description, weight or category.
 */
export const toStudentRun = (r: CodeRun) => ({
  id: r.id, problemId: r.problemId, language: r.language, status: r.status, stdin: r.stdin, stdout: r.stdout, stderr: r.stderr,
  compileOutput: r.compileOutput, executionTimeMs: r.executionTimeMs, memoryKb: r.memoryKb, exitCode: r.exitCode, createdAt: r.createdAt, completedAt: r.completedAt,
});

const num = (d: unknown) => (d === null || d === undefined ? null : Number(d));

export const toStudentSubmissionSummary = (s: Submission) => ({
  id: s.id, problemId: s.problemId, testId: s.testId, attemptNumber: s.attemptNumber, language: s.language, status: s.status,
  passedCount: s.passedCount, totalCount: s.totalCount, score: num(s.score), totalMarks: s.totalMarks, penaltyPercent: s.penaltyPercent,
  executionTimeMs: s.executionTimeMs, memoryKb: s.memoryKb, submittedAt: s.submittedAt, completedAt: s.completedAt,
});

export function toStudentSubmissionDetail(s: Submission & { results: SubmissionResult[] }, publicCases: Map<string, { input: string; expectedOutput: string; description: string | null }>) {
  return {
    ...toStudentSubmissionSummary(s),
    rawScore: num(s.rawScore),
    sourceCode: s.sourceCode, // the student's own code
    errorMessage: s.errorMessage,
    results: s.results.sort((a, b) => a.ordinal - b.ordinal).map((r) => {
      const base = { ordinal: r.ordinal, hidden: r.isHidden, status: r.status, executionTimeMs: r.executionTimeMs, memoryKb: r.memoryKb };
      if (r.isHidden) return base;
      const pc = r.testCaseId ? publicCases.get(r.testCaseId) : undefined;
      return { ...base, input: pc?.input ?? null, expectedOutput: pc?.expectedOutput ?? null, description: pc?.description ?? null, actualOutput: r.stdoutPreview };
    }),
  };
}
