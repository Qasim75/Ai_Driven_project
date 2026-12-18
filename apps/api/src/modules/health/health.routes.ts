import { Router } from "express";
import type { HealthReport } from "@vn/shared";
import { prisma } from "../../lib/prisma";
import { redis } from "../../lib/redis";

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
    services: { database, redis: cache },
  };
  res.status(report.status === "ok" ? 200 : 503).json(report);
});
