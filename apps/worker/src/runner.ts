import { Worker, UnrecoverableError, type Job } from "bullmq";
import { DEFAULT_JOB_OPTIONS, EXECUTION_QUEUE, isTransient, type ExecutionJob } from "@vn/execution";
import { handleFinalFailure, processJob, type Deps } from "./processor";

/**
 * The BullMQ consumer. Used by the worker process (index.ts) and by integration tests,
 * so tests exercise exactly the production pipeline: Redis queue → processor → Judge0 API → Postgres.
 */
export function createExecutionWorker(deps: Deps, opts: { redisUrl: string; prefix: string; concurrency: number; lockDurationMs?: number }) {
  const worker = new Worker<ExecutionJob>(EXECUTION_QUEUE, async (job: Job<ExecutionJob>) => {
    try {
      await processJob(deps, job.data);
    } catch (err) {
      // Transient → BullMQ retries with exponential backoff. Anything else → no retries.
      if (isTransient(err)) throw err;
      throw new UnrecoverableError((err as Error).message);
    }
  }, { connection: { url: opts.redisUrl, maxRetriesPerRequest: null }, prefix: opts.prefix, concurrency: opts.concurrency, lockDuration: opts.lockDurationMs ?? 180_000, maxStalledCount: 2 });

  worker.on("failed", async (job, err) => {
    if (!job) return;
    const final = err instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? DEFAULT_JOB_OPTIONS.attempts);
    if (final) await handleFinalFailure(deps, job.data, err).catch((e) => deps.log.error({ error: (e as Error).message }, "final-failure handler failed"));
  });
  worker.on("error", (e) => deps.log.error({ error: e.message }, "worker error"));
  return worker;
}
