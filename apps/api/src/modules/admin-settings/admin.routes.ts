import { Router } from "express";
import { z } from "zod";
import { authorize } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { prisma } from "../../lib/prisma";
import { audit } from "../../lib/audit";
import { notFound } from "../../lib/errors";
import { env } from "../../config/env";
import { getExecutionEngine } from "../execution/execution.adapter";
import { getQueue } from "../execution/queue";

export const adminRouter = Router();
adminRouter.use(...authorize("ADMIN"));

adminRouter.get("/overview", async (_req, res, next) => {
  try {
    const grouped = await prisma.user.groupBy({ by: ["roleId"], where: { deletedAt: null }, _count: { _all: true } });
    const roles = await prisma.role.findMany();
    const counts = Object.fromEntries(roles.map((r) => [r.name, grouped.find((g) => g.roleId === r.id)?._count._all ?? 0]));
    const activeSessions = await prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } });
    const recentAudit = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { actor: { select: { name: true, email: true } } } });
    res.json({ users: counts, activeSessions, recentAudit });
  } catch (e) { next(e); }
});

/** Execution engine + queue status for the admin dashboard. No Judge0 URL, token or raw responses are returned. */
adminRouter.get("/execution", async (_req, res, next) => {
  try {
    const engine = getExecutionEngine() as ReturnType<typeof getExecutionEngine> & { languageStatus?: () => { language: string; judge0Id: number; ok: boolean; installedName: string | null; problem: string | null }[] };
    let queue: Record<string, number> | null = null, workers: number | null = null;
    try {
      const q = getQueue();
      queue = await Promise.race([q.getJobCounts("waiting", "active", "delayed", "failed", "completed"), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 2000))]);
      workers = (await q.getWorkers()).length;
    } catch { queue = null; }
    res.json({
      configured: Boolean(env.JUDGE0_URL), engine: engine.name, available: engine.isAvailable(),
      languages: engine.languageStatus?.().map((l) => ({ language: l.language, judge0Id: l.judge0Id, ok: l.ok, installedName: l.installedName, problem: l.problem })) ?? [],
      queue, workers,
    });
  } catch (e) { next(e); }
});

adminRouter.get("/settings", async (_req, res, next) => {
  try {
    res.json({ items: await prisma.platformSetting.findMany({ orderBy: { key: "asc" } }) });
  } catch (e) { next(e); }
});

const settingValue = z.object({ value: z.union([z.string().max(500), z.number(), z.boolean()]) });

adminRouter.patch("/settings/:key", validateBody(settingValue), async (req, res, next) => {
  try {
    const existing = await prisma.platformSetting.findUnique({ where: { key: req.params.key } });
    if (!existing) throw notFound("Setting not found");
    const updated = await prisma.platformSetting.update({ where: { key: existing.key }, data: { value: req.body.value, updatedById: req.auth!.userId } });
    await audit({ actorId: req.auth!.userId, action: "setting.update", entity: "PlatformSetting", entityId: existing.key, metadata: { from: existing.value, to: req.body.value }, ipAddress: req.ip });
    res.json({ setting: updated });
  } catch (e) { next(e); }
});
