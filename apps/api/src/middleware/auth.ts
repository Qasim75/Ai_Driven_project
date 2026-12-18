import type { NextFunction, Request, Response } from "express";
import type { RoleName } from "@vn/shared";
import { env } from "../config/env";
import { forbidden, unauthorized } from "../lib/errors";
import { findActiveSession } from "../modules/auth/session.service";

/** Resolves the session cookie into req.auth. Rejects with 401 when missing/invalid. */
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

/** Server-side role check. Must run after requireAuth. */
export const requireRole = (...roles: RoleName[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.auth) return next(unauthorized());
  if (!roles.includes(req.auth.role)) return next(forbidden());
  next();
};
