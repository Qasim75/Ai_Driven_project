import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { prisma } from "./lib/prisma";
import { redis } from "./lib/redis";
import { flushMail } from "./lib/mailer";
import { Judge0Client, Judge0ExecutionEngine, languageMapFromEnv } from "@vn/execution";
import { setExecutionEngine } from "./modules/execution/execution.adapter";
import { closeQueue } from "./modules/execution/queue";
import { queueDispatcher, setValidationDispatcher } from "./modules/problems/validation-dispatch";

async function main() {
  await prisma.$connect();
  await redis.connect();
  if (env.JUDGE0_URL) {
    // Real engine: availability = Judge0 reachable and every language id verified against /languages.
    const engine = new Judge0ExecutionEngine({
      client: new Judge0Client({ baseUrl: env.JUDGE0_URL, authToken: env.JUDGE0_AUTH_TOKEN, authHeader: env.JUDGE0_AUTH_HEADER }),
      languages: languageMapFromEnv(),
      onHealthChange: (ok, detail) => (ok ? logger.info("execution engine available (Judge0)") : logger.warn({ detail }, "execution engine unavailable")),
    });
    await engine.checkHealth();
    engine.startHealthChecks();
    setExecutionEngine(engine);
    setValidationDispatcher(queueDispatcher); // validations run in the worker
  } else {
    logger.warn("JUDGE0_URL not set: code execution disabled, reference validation stays pending");
  }
  const server = createApp().listen(env.PORT, () => logger.info(`API listening on :${env.PORT}`));

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await flushMail();
      await closeQueue();
      await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
      process.exit(0);
    });
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  logger.fatal({ err }, "failed to start");
  process.exit(1);
});
