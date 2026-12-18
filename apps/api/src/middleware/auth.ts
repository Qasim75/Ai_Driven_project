import type { NextFunction, Request, Response } from "express";
import type { RoleName } from "@vn/shared";
import { env } from "../config/env";
import { forbidden, unauthorized } from "../lib/errors";
import { findActiveSession } from "../modules/auth/session.service";

/**
 * Authentication + session validation + account status validation in one step:
 * a request passes only with an unexpired, unrevoked session whose account is active and not deleted.
 * Deactivating a user therefore cuts off their existing sessions on the very next request.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[env.SESSION_COOKIE_NAME];
    if (typeof token !== "string" || token.length === 0) return next(unauthorized());
    const session = await findActiveSession(token);
    if (!session) return next(unauthorized("Session expired or invalid"));
    req.auth = { userId: session.user.id, sessionId: session.id, role: session.user.role.name };
    next();
  } catch (err) {
    next(err);
  }
}

/** Role authorization. Must run after requireAuth. */
export const requireRole = (...roles: RoleName[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.auth) return next(unauthorized());
  if (!roles.includes(req.auth.role)) return next(forbidden());
  next();
};

/** Convenience: authenticate then authorize. */
export const authorize = (...roles: RoleName[]) => [requireAuth, requireRole(...roles)];
