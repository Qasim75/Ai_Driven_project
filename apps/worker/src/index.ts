import { Judge0Client, Judge0ExecutionEngine, languageMapFromEnv } from "@vn/execution";
import { loadConfig } from "./config";
import { makePrisma } from "./db";
import { makeLogger } from "./logger";
import { sweep, type Deps } from "./processor";
import { createExecutionWorker } from "./runner";

const cfg = loadConfig();
const log = makeLogger(cfg.LOG_LEVEL, cfg.NODE_ENV === "development");
const prisma = makePrisma(cfg.DATABASE_URL);
const engine = new Judge0ExecutionEngine({
  client: new Judge0Client({ baseUrl: cfg.JUDGE0_URL, authToken: cfg.JUDGE0_AUTH_TOKEN, authHeader: cfg.JUDGE0_AUTH_HEADER, pollTimeoutMs: cfg.JUDGE0_POLL_TIMEOUT_MS }),
  languages: languageMapFromEnv(),
  onHealthChange: (ok, detail) => (ok ? log.info("Judge0 available; language ids verified") : log.error({ detail }, "Judge0 not available")),
});
const deps: Deps = { prisma, engine, log };

async function main() {
  await engine.checkHealth();
  for (const l of engine.languageStatus()) log.info({ language: l.language, judge0Id: l.judge0Id, ok: l.ok, installed: l.installedName, problem: l.problem }, "language mapping");
  engine.startHealthChecks();

  const worker = createExecutionWorker(deps, { redisUrl: cfg.REDIS_URL, prefix: cfg.EXECUTION_QUEUE_PREFIX, concurrency: cfg.WORKER_CONCURRENCY });

  const sweeper = setInterval(() => void sweep(deps, { stuckAfterSec: cfg.EXECUTION_STUCK_AFTER_SEC, runRetentionDays: cfg.RUN_RETENTION_DAYS }).catch((e) => log.error({ e: e.message }, "sweep failed")), 60_000);
  log.info({ concurrency: cfg.WORKER_CONCURRENCY }, "worker started");

  const shutdown = async (signal: string) => {
    log.info(`${signal}: draining`);
    clearInterval(sweeper);
    engine.stopHealthChecks();
    await worker.close(); // waits for active jobs; unfinished ones are picked up again (idempotent claim)
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((e) => { log.fatal({ error: (e as Error).message }, "worker failed to start"); process.exit(1); });
