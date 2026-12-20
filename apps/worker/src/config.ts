import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  EXECUTION_QUEUE_PREFIX: z.string().default("vn"),
  JUDGE0_URL: z.string().url(),
  JUDGE0_AUTH_TOKEN: z.string().optional(),
  JUDGE0_AUTH_HEADER: z.string().default("X-Auth-Token"),
  JUDGE0_POLL_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(64).default(4),
  /** QUEUED/RUNNING longer than this → INTERNAL_ERROR (queue timeout / crashed run). */
  EXECUTION_STUCK_AFTER_SEC: z.coerce.number().int().positive().default(600),
  RUN_RETENTION_DAYS: z.coerce.number().int().min(1).default(7),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export type WorkerConfig = z.infer<typeof schema>;
export function loadConfig(env = process.env): WorkerConfig {
  const r = schema.safeParse(env);
  if (!r.success) {
    console.error(`Invalid worker configuration:\n${r.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n")}`);
    process.exit(1);
  }
  return r.data;
}
