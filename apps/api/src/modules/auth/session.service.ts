import crypto from "node:crypto";
import { env } from "../../config/env";
import { prisma, type Tx } from "../../lib/prisma";

export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

export async function createSession(userId: string, meta: { ip?: string; userAgent?: string; persistent?: boolean }) {
  const token = crypto.randomBytes(32).toString("base64url");
  const hours = meta.persistent ? env.SESSION_TTL_HOURS : env.SESSION_SHORT_TTL_HOURS;
  const expiresAt = new Date(Date.now() + hours * 3600 * 1000);
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token), userId, expiresAt, persistent: Boolean(meta.persistent),
      ipAddress: meta.ip?.slice(0, 64), userAgent: meta.userAgent?.slice(0, 512),
    },
  });
  return { token, expiresAt, persistent: Boolean(meta.persistent) };
}

/** Valid = exists, not revoked, not expired, and the account is active and not deleted. */
export async function findActiveSession(token: string) {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: { role: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;
  if (!session.user.isActive || session.user.deletedAt) return null;
  if (Date.now() - session.lastSeenAt.getTime() > 60_000) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
  }
  return session;
}

export async function revokeSession(sessionId: string) {
  await prisma.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
}

export async function revokeAllUserSessions(userId: string, opts: { exceptSessionId?: string; db?: Tx } = {}) {
  const db = opts.db ?? prisma;
  const res = await db.session.updateMany({
    where: { userId, revokedAt: null, ...(opts.exceptSessionId ? { id: { not: opts.exceptSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
  return res.count;
}
