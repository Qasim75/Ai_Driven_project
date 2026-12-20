import { Queue } from "bullmq";
import { DEFAULT_JOB_OPTIONS, EXECUTION_QUEUE, jobId, type ExecutionJob } from "@vn/execution";
import { env } from "../../config/env";

let queue: Queue<ExecutionJob> | null = null;

/** Producer side of the execution queue (the worker app consumes it). Uses the existing Redis. */
export function getQueue() {
  queue ??= new Queue<ExecutionJob>(EXECUTION_QUEUE, {
    connection: { url: env.REDIS_URL, maxRetriesPerRequest: null },
    prefix: env.EXECUTION_QUEUE_PREFIX,
    defaultJobOptions: DEFAULT_JOB_OPTIONS,
  });
  return queue;
}

export class QueueUnavailableError extends Error {}

/** Adds a job with a deterministic id, so the same run/submission can't be queued twice. */
export async function enqueue(job: ExecutionJob) {
  try {
    const q = getQueue();
    // Validation jobs may be re-run later: drop a finished job with the same id first.
    if (job.kind === "validate") {
      const old = await q.getJob(jobId(job));
      if (old && (await old.isCompleted() || await old.isFailed())) await old.remove();
    }
    await q.add(job.kind, job, { jobId: jobId(job) });
  } catch (e) {
    throw new QueueUnavailableError((e as Error).message);
  }
}

export async function waitingCount() {
  return getQueue().getWaitingCount();
}

/** Removes a job that hasn't started yet. Returns false if it's already active/finished. */
export async function removeIfWaiting(job: ExecutionJob) {
  const j = await getQueue().getJob(jobId(job));
  if (!j) return true;
  const state = await j.getState();
  if (["waiting", "paused", "delayed", "prioritized", "waiting-children"].includes(state)) { await j.remove(); return true; }
  return false;
}

export async function closeQueue() { await queue?.close(); queue = null; }
