import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";

export async function audit(entry: { actorId?: string | null; action: string; entity: string; entityId?: string; metadata?: Prisma.InputJsonValue; ipAddress?: string }) {
  try {
    await prisma.auditLog.create({ data: { ...entry, actorId: entry.actorId ?? null } });
  } catch (err) {
    // Auditing must never break the request it describes.
    logger.error({ err }, "failed to write audit log");
  }
}
