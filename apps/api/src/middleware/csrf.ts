import type { NextFunction, Request, Response } from "express";
import { CSRF_HEADER } from "@vn/shared";
import { corsOrigins } from "../config/env";
import { forbidden } from "../lib/errors";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence for cookie-authenticated, state-changing requests (layered on SameSite=Lax):
 * 1. A custom header must be present. Plain HTML forms cannot set headers, and a cross-origin
 *    fetch with a custom header triggers a CORS preflight that our allow-list rejects.
 * 2. If the browser sends an Origin header it must be on the allow-list.
 */
export function csrfGuard(req: Request, _res: Response, next: NextFunction) {
  if (SAFE.has(req.method)) return next();
  if (req.get(CSRF_HEADER) !== "1") return next(forbidden("Missing CSRF header"));
  const origin = req.get("origin");
  if (origin && !corsOrigins.includes(origin)) return next(forbidden("Origin not allowed"));
  next();
}
