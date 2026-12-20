import { Router } from "express";
import type { HealthReport } from "@vn/shared";
import { prisma } from "../../lib/prisma";
import { redis } from "../../lib/redis";
import { env } from "../../config/env";
import { getExecutionEngine } from "../execution/execution.adapter";

export const healthRouter = Router();

async function probe(fn: () => Promise<unknown>) {
  const start = Date.now();
  try {
    await Promise.race([fn(), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 2000))]);
    return { status: "up" as const, latencyMs: Date.now() - start };
  } catch {
    return { status: "down" as const };
  }
}

healthRouter.get("/", async (_req, res) => {
  const [database, cache] = await Promise.all([probe(() => prisma.$queryRaw`SELECT 1`), probe(() => redis.ping())]);
  const report: HealthReport = {
    status: database.status === "up" && cache.status === "up" ? "ok" : "degraded",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    // Execution is reported only when configured; it doesn't change the overall API status (Run/Submit return 503 on their own).
    services: { database, redis: cache, ...(env.JUDGE0_URL ? { execution: { status: getExecutionEngine().isAvailable() ? ("up" as const) : ("down" as const) } } : {}) },
  };
  res.status(report.status === "ok" ? 200 : 503).json(report);
});
