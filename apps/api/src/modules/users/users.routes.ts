import express, { Router } from "express";
import { z } from "zod";
import {
  adminCreateUserSchema, adminDeleteSchema, adminStatusSchema, adminUpdateUserSchema, CSV_IMPORT_MAX_ROWS, ROLES, USER_STATUSES,
} from "@vn/shared";
import { authorize } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { prisma } from "../../lib/prisma";
import { audit } from "../../lib/audit";
import { badRequest } from "../../lib/errors";
import { toCsv } from "../../lib/csv";
import { revokeAllUserSessions } from "../auth/session.service";
import { toAccountProfile } from "./user.mapper";
import * as users from "./users.service";
import { commitImport, previewCsv, TEMPLATE_HEADERS } from "./import.service";

export const usersRouter = Router();
usersRouter.use(...authorize("ADMIN"));

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  role: z.enum(ROLES).optional(),
  status: z.enum(USER_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(["createdAt", "name", "email", "lastLoginAt"]).default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

const listWhere = (q: Pick<z.infer<typeof listQuery>, "role" | "status" | "q">) => ({
  deletedAt: null,
  ...(q.role ? { role: { name: q.role } } : {}),
  ...users.statusWhere(q.status),
  ...(q.q ? { OR: [{ email: { contains: q.q, mode: "insensitive" as const } }, { name: { contains: q.q, mode: "insensitive" as const } }] } : {}),
});

usersRouter.get("/stats", async (_req, res, next) => {
  try { res.json({ stats: await users.userStats() }); } catch (e) { next(e); }
});

usersRouter.get("/", async (req, res, next) => {
  try {
    const q = listQuery.parse(req.query);
    const where = listWhere(q);
    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({ where, include: { role: true }, orderBy: { [q.sort]: q.order }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      prisma.user.count({ where }),
    ]);
    res.json({ items: items.map(toAccountProfile), total, page: q.page, pageSize: q.pageSize });
  } catch (e) { next(e); }
});

/** Spreadsheet-safe export of the current filter (formula injection neutralised in lib/csv.ts). */
usersRouter.get("/export.csv", async (req, res, next) => {
  try {
    const q = listQuery.omit({ page: true, pageSize: true }).parse(req.query);
    const items = await prisma.user.findMany({ where: listWhere(q), include: { role: true }, orderBy: { [q.sort]: q.order }, take: 10_000 });
    const rows = [["name", "email", "role", "status", "email_verified", "registered_at", "last_login_at"],
      ...items.map((u) => { const p = toAccountProfile(u); return [p.name, p.email, p.role, p.status, p.emailVerified ? "yes" : "no", p.createdAt, p.lastLoginAt ?? ""]; })];
    await audit({ actorId: req.auth!.userId, action: "user.export", entity: "User", metadata: { count: items.length }, ipAddress: req.ip });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="violet-nexus-users.csv"');
    res.send(toCsv(rows));
  } catch (e) { next(e); }
});

usersRouter.get("/import/template", (_req, res) => {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="student-import-template.csv"');
  res.send(toCsv([TEMPLATE_HEADERS, ["Ayesha Khan", "ayesha.khan@example.edu"], ["Bilal Ahmed", "bilal.ahmed@example.edu"]]));
});

// CSV text can exceed the global 100 kB JSON limit.
const bigJson = express.json({ limit: "2mb" });

usersRouter.post("/import/preview", bigJson, validateBody(z.object({ csv: z.string().min(1, "The file is empty").max(2_000_000) })), async (req, res, next) => {
  try { res.json(await previewCsv(req.body.csv)); } catch (e) { next(e); }
});

const commitSchema = z.object({
  rows: z.array(z.object({ row: z.number().int().min(1), name: z.string().max(200), email: z.string().max(320) })).max(CSV_IMPORT_MAX_ROWS),
});
usersRouter.post("/import/commit", bigJson, validateBody(commitSchema), async (req, res, next) => {
  try {
    const result = await commitImport(req.body.rows, req.auth!.userId);
    await audit({ actorId: req.auth!.userId, action: "user.import", entity: "User", metadata: { ...result.summary }, ipAddress: req.ip });
    res.json(result);
  } catch (e) { next(e); }
});

usersRouter.get("/:id", async (req, res, next) => {
  try {
    const user = await users.loadManagedUser(req.params.id);
    const [activeSessions, history] = await prisma.$transaction([
      prisma.session.count({ where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } } }),
      prisma.auditLog.findMany({
        where: { OR: [{ entityId: user.id }, { actorId: user.id }] }, orderBy: { createdAt: "desc" }, take: 15,
        select: { id: true, action: true, createdAt: true, actor: { select: { name: true } } },
      }),
    ]);
    res.json({ user: { ...toAccountProfile(user), activeSessions }, history });
  } catch (e) { next(e); }
});

usersRouter.post("/", validateBody(adminCreateUserSchema), async (req, res, next) => {
  try {
    const user = await users.createUser(req.body, req.auth!.userId);
    await audit({ actorId: req.auth!.userId, action: "user.create", entity: "User", entityId: user.id, metadata: { role: req.body.role, invited: true }, ipAddress: req.ip });
    res.status(201).json({ user: toAccountProfile(user) });
  } catch (e) { next(e); }
});

usersRouter.patch("/:id", validateBody(adminUpdateUserSchema), async (req, res, next) => {
  try {
    const target = await users.loadManagedUser(req.params.id);
    users.assertCanManage(target, req.auth!.userId);
    const { name, bio, role } = req.body as z.infer<typeof adminUpdateUserSchema>;
    if (name === undefined && bio === undefined && role === undefined) throw badRequest("Nothing to update");
    const roleChanged = role !== undefined && role !== target.role.name;
    const updated = await prisma.$transaction(async (tx) => {
      const newRole = roleChanged ? await tx.role.findUniqueOrThrow({ where: { name: role } }) : null;
      const u = await tx.user.update({
        where: { id: target.id },
        data: { ...(name !== undefined ? { name } : {}), ...(bio !== undefined ? { bio: bio || null } : {}), ...(newRole ? { roleId: newRole.id } : {}) },
        include: { role: true },
      });
      // Permissions changed: force a fresh login so no session keeps the old role.
      if (roleChanged) await revokeAllUserSessions(target.id, { db: tx });
      return u;
    });
    const fields = [name !== undefined && "name", bio !== undefined && "bio"].filter(Boolean);
    if (fields.length) await audit({ actorId: req.auth!.userId, action: "user.update", entity: "User", entityId: target.id, metadata: { fields }, ipAddress: req.ip });
    if (roleChanged) await audit({ actorId: req.auth!.userId, action: "user.role_change", entity: "User", entityId: target.id, metadata: { from: target.role.name, to: role }, ipAddress: req.ip });
    res.json({ user: toAccountProfile(updated) });
  } catch (e) { next(e); }
});

usersRouter.patch("/:id/status", validateBody(adminStatusSchema), async (req, res, next) => {
  try {
    const target = await users.loadManagedUser(req.params.id);
    users.assertCanManage(target, req.auth!.userId);
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({ where: { id: target.id }, data: { isActive: req.body.isActive, ...(req.body.isActive ? { lockedUntil: null, failedLoginCount: 0 } : {}) }, include: { role: true } });
      if (!req.body.isActive) await revokeAllUserSessions(target.id, { db: tx });
      return u;
    });
    await audit({ actorId: req.auth!.userId, action: req.body.isActive ? "user.reactivate" : "user.deactivate", entity: "User", entityId: target.id, ipAddress: req.ip });
    res.json({ user: toAccountProfile(updated) });
  } catch (e) { next(e); }
});

usersRouter.post("/:id/invitation", async (req, res, next) => {
  try {
    const user = await users.resendInvitation(req.params.id, req.auth!.userId);
    await audit({ actorId: req.auth!.userId, action: "user.invitation_resent", entity: "User", entityId: user.id, ipAddress: req.ip });
    res.json({ message: "Invitation sent" });
  } catch (e) { next(e); }
});

usersRouter.delete("/:id", validateBody(adminDeleteSchema), async (req, res, next) => {
  try {
    const user = await users.softDeleteUser(req.params.id, req.body.confirmEmail, req.auth!.userId);
    await audit({ actorId: req.auth!.userId, action: "user.delete", entity: "User", entityId: user.id, metadata: { role: user.role.name, mode: "anonymise" }, ipAddress: req.ip });
    res.status(204).end();
  } catch (e) { next(e); }
});
