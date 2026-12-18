import { Router } from "express";
import argon2 from "argon2";
import { changePasswordSchema, profileUpdateSchema } from "@vn/shared";
import { requireAuth } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { prisma } from "../../lib/prisma";
import { audit } from "../../lib/audit";
import { badRequest } from "../../lib/errors";
import { assertPasswordPolicy, hashPassword } from "../auth/auth.service";
import { revokeAllUserSessions } from "../auth/session.service";
import { toAccountProfile } from "../users/user.mapper";

/** Self-service account endpoints, for every role. Role, email and status are not editable here. */
export const accountRouter = Router();
accountRouter.use(requireAuth);

accountRouter.get("/", async (req, res, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, include: { role: true } });
    const activeSessions = await prisma.session.count({ where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } } });
    res.json({ account: toAccountProfile(user), activeSessions });
  } catch (e) { next(e); }
});

accountRouter.patch("/", validateBody(profileUpdateSchema), async (req, res, next) => {
  try {
    const data: { name?: string; bio?: string | null } = {};
    if (req.body.name !== undefined) data.name = req.body.name;
    if (req.body.bio !== undefined) data.bio = req.body.bio || null;
    if (Object.keys(data).length === 0) throw badRequest("Nothing to update");
    const user = await prisma.user.update({ where: { id: req.auth!.userId }, data, include: { role: true } });
    await audit({ actorId: user.id, action: "account.update", entity: "User", entityId: user.id, metadata: { fields: Object.keys(data) }, ipAddress: req.ip });
    res.json({ account: toAccountProfile(user) });
  } catch (e) { next(e); }
});

accountRouter.post("/password", validateBody(changePasswordSchema), async (req, res, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, include: { role: true } });
    if (!user.passwordHash || !(await argon2.verify(user.passwordHash, req.body.currentPassword))) {
      throw badRequest("Current password is incorrect", [{ path: "currentPassword", message: "Current password is incorrect" }]);
    }
    assertPasswordPolicy(req.body.newPassword, user.role.name, "newPassword");
    const passwordHash = await hashPassword(req.body.newPassword);
    const revoked = await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      return revokeAllUserSessions(user.id, { exceptSessionId: req.auth!.sessionId, db: tx });
    });
    await audit({ actorId: user.id, action: "account.password_change", entity: "User", entityId: user.id, metadata: { otherSessionsRevoked: revoked }, ipAddress: req.ip });
    res.json({ message: "Password changed. Other devices were signed out.", otherSessionsRevoked: revoked });
  } catch (e) { next(e); }
});

/** Signs out every other device but keeps this one. */
accountRouter.post("/sessions/revoke-others", async (req, res, next) => {
  try {
    const revoked = await revokeAllUserSessions(req.auth!.userId, { exceptSessionId: req.auth!.sessionId });
    await audit({ actorId: req.auth!.userId, action: "account.sessions_revoked", entity: "User", entityId: req.auth!.userId, metadata: { revoked }, ipAddress: req.ip });
    res.json({ revoked });
  } catch (e) { next(e); }
});
