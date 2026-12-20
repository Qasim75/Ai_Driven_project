/** BullMQ contract shared by the API (producer) and the worker (consumer). */
export const EXECUTION_QUEUE = "execution";

export type ExecutionJob =
  | { kind: "run"; runId: string }
  | { kind: "submission"; submissionId: string }
  | { kind: "validate"; problemId: string; triggeredById: string | null };

/** Deterministic job ids: BullMQ refuses a second job with the same id while the first exists (dedupe). */
export const jobId = (j: ExecutionJob) => (j.kind === "run" ? `run-${j.runId}` : j.kind === "submission" ? `submission-${j.submissionId}` : `validate-${j.problemId}`);

/** Only infrastructure failures are retried; see isTransient(). */
export const DEFAULT_JOB_OPTIONS = { attempts: 3, backoff: { type: "exponential" as const, delay: 2000 }, removeOnComplete: { age: 3600, count: 1000 }, removeOnFail: { age: 24 * 3600 } };
