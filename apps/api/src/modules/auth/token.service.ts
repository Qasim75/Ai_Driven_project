import crypto from "node:crypto";
import type { AuthTokenType } from "@prisma/client";
import { prisma, type Tx } from "../../lib/prisma";
import { hashToken } from "./session.service";

/**
 * Issues a single-use token. Any earlier unused token of the same type for the user
 * is invalidated, so only the newest link works.
 */
export async function issueToken(userId: string, type: AuthTokenType, ttlMs: number, db: Tx | typeof prisma = prisma) {
  const token = crypto.randomBytes(32).toString("base64url");
  await db.authToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } });
  await db.authToken.create({ data: { tokenHash: hashToken(token), type, userId, expiresAt: new Date(Date.now() + ttlMs) } });
  return token;
}

/** Looks a token up without using it (e.g. to show the invitation page). */
export async function peekToken(token: string, type: AuthTokenType) {
  const row = await prisma.authToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: { include: { role: true } } } });
  if (!row || row.type !== type || row.usedAt || row.expiresAt <= new Date() || row.user.deletedAt) return null;
  return row;
}

/**
 * Atomically marks the token used. The conditional update means two concurrent
 * requests with the same token cannot both succeed.
 */
export async function consumeToken(tx: Tx, token: string, type: AuthTokenType) {
  const tokenHash = hashToken(token);
  const { count } = await tx.authToken.updateMany({
    where: { tokenHash, type, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (count !== 1) return null;
  return tx.authToken.findUnique({ where: { tokenHash }, include: { user: { include: { role: true } } } });
}
