import { Router } from "express";
import { z } from "zod";
import { ROLES } from "@vn/shared";
import { requireAuth, requireRole } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { prisma } from "../../lib/prisma";
import { audit } from "../../lib/audit";
import { badRequest, notFound } from "../../lib/errors";
import { revokeAllUserSessions } from "../auth/session.service";
import { toPublicUser } from "./user.mapper";

export const usersRouter = Router();
usersRouter.use(requireAuth, requireRole("ADMIN"));

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  role: z.enum(ROLES).optional(),
  q: z.string().trim().max(100).optional(),
});

usersRouter.get("/", async (req, res, next) => {
  try {
    const { page, pageSize, role, q } = listQuery.parse(req.query);
    const where = {
      ...(role ? { role: { name: role } } : {}),
      ...(q ? { OR: [{ email: { contains: q, mode: "insensitive" as const } }, { name: { contains: q, mode: "insensitive" as const } }] } : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({ where, include: { role: true }, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
      prisma.user.count({ where }),
    ]);
    res.json({ items: items.map((u) => ({ ...toPublicUser(u), isActive: u.isActive, lastLoginAt: u.lastLoginAt })), total, page, pageSize });
  } catch (e) { next(e); }
});

usersRouter.patch("/:id/status", validateBody(z.object({ isActive: z.boolean() })), async (req, res, next) => {
  try {
    if (req.params.id === req.auth!.userId) throw badRequest("You cannot change your own account status");
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) throw notFound("User not found");
    const updated = await prisma.user.update({ where: { id: user.id }, data: { isActive: req.body.isActive }, include: { role: true } });
    if (!req.body.isActive) await revokeAllUserSessions(user.id);
    await audit({ actorId: req.auth!.userId, action: req.body.isActive ? "user.activate" : "user.deactivate", entity: "User", entityId: user.id, ipAddress: req.ip });
    res.json({ user: { ...toPublicUser(updated), isActive: updated.isActive } });
  } catch (e) { next(e); }
});
