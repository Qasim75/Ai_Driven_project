import "./setup-env";
import pino from "pino";
import type { Worker } from "bullmq";
import { DEFAULT_LANGUAGES, Judge0Client, Judge0ExecutionEngine } from "@vn/execution";
import { startFakeJudge0, type FakeJudge0 } from "../../../packages/execution/testing/fake-judge0";
import { createExecutionWorker } from "../../worker/src/runner";
import { prisma } from "../src/lib/prisma";
import { resetExecutionEngine, setExecutionEngine } from "../src/modules/execution/execution.adapter";
import { closeQueue, getQueue } from "../src/modules/execution/queue";
import { queueDispatcher, resetValidationDispatcher, setValidationDispatcher } from "../src/modules/problems/validation-dispatch";

/**
 * Full asynchronous pipeline for integration tests:
 * API (real routes) → BullMQ on the real Redis → the real worker consumer (apps/worker) → Judge0 REST API → Postgres.
 * The only substitute is the Judge0 server itself: a TEST DOUBLE that speaks Judge0's API but doesn't execute code
 * (see packages/execution/testing/fake-judge0.ts). Real code execution is covered by packages/execution/tests/judge0.real.test.ts.
 */
export interface Pipeline { fake: FakeJudge0; engine: Judge0ExecutionEngine; worker: Worker; stop(): Promise<void> }

export async function startPipeline(): Promise<Pipeline> {
  const fake = await startFakeJudge0();
  const engine = new Judge0ExecutionEngine({ client: new Judge0Client({ baseUrl: fake.url, pollIntervalMs: 20, requestTimeoutMs: 3000 }), languages: DEFAULT_LANGUAGES });
  if (!(await engine.checkHealth())) throw new Error("fake Judge0 not healthy");
  setExecutionEngine(engine);
  setValidationDispatcher(queueDispatcher);
  await getQueue().obliterate({ force: true });
  const log = pino({ level: "silent" });
  const worker = createExecutionWorker({ prisma: prisma as never, engine, log }, { redisUrl: process.env.REDIS_URL!, prefix: "vntest", concurrency: 2 });
  await worker.waitUntilReady();
  return {
    fake, engine, worker,
    async stop() {
      await worker.close();
      await getQueue().obliterate({ force: true }).catch(() => undefined);
      await closeQueue();
      await fake.close();
      resetExecutionEngine();
      resetValidationDispatcher();
    },
  };
}

/** Polls until `get` returns a value matching `done` (default 10 s). */
export async function waitFor<T>(get: () => Promise<T>, done: (v: T) => boolean, timeoutMs = 10_000): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const v = await get();
    if (done(v)) return v;
    if (Date.now() > until) throw new Error(`timed out waiting; last value: ${JSON.stringify(v)}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}
