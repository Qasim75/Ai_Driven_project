import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  CORS_ORIGINS: z.string().default("http://localhost:5173"),
  SESSION_COOKIE_NAME: z.string().min(1).default("vn_session"),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().max(24 * 30).default(24 * 7),
  COOKIE_SECURE: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  TRUST_PROXY: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),

  /** Public URL of the web app, used to build links in emails. */
  APP_URL: z.string().url().default("http://localhost:5173"),
  SESSION_SHORT_TTL_HOURS: z.coerce.number().int().positive().max(72).default(12),

  SMTP_HOST: z.string().min(1).default("localhost"),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_SECURE: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().min(3).default("Violet Nexus <no-reply@violetnexus.dev>"),

  VERIFICATION_TTL_HOURS: z.coerce.number().int().positive().default(24),
  RESET_TTL_MINUTES: z.coerce.number().int().positive().max(240).default(30),
  INVITE_TTL_HOURS: z.coerce.number().int().positive().default(72),
  LOCKOUT_THRESHOLD: z.coerce.number().int().min(3).max(20).default(5),
  LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),

  /** Module 4. When unset, the API runs without an execution engine (Module 3 behaviour: validation stays pending). */
  JUDGE0_URL: z.string().url().optional(),
  JUDGE0_AUTH_TOKEN: z.string().optional(),
  JUDGE0_AUTH_HEADER: z.string().default("X-Auth-Token"),
  EXECUTION_QUEUE_PREFIX: z.string().default("vn"),
  /** Reject new runs/submissions with 503 when this many jobs are waiting. */
  EXECUTION_QUEUE_MAX: z.coerce.number().int().positive().default(1000),
  RUN_RATE_PER_MIN: z.coerce.number().int().positive().default(30),
  SUBMIT_RATE_PER_MIN: z.coerce.number().int().positive().default(10),
  MAX_PENDING_PER_STUDENT: z.coerce.number().int().positive().default(3),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    // eslint-disable-next-line no-console
    console.error(`Invalid environment configuration:\n${issues}`);
    process.exit(1);
  }
  return parsed.data;
}

export const env = loadEnv();
export const corsOrigins = env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
