import rateLimit from "express-rate-limit";
import { env } from "../config/env";

const message = { error: { code: "RATE_LIMITED", message: "Too many requests, please try again later" } };

/** In-memory store: fine for a single API instance. Swap to a Redis store when scaling horizontally. */
export const makeApiLimiter = (limit = env.RATE_LIMIT_MAX) =>
  rateLimit({ windowMs: env.RATE_LIMIT_WINDOW_MS, limit, standardHeaders: "draft-7", legacyHeaders: false, message });

/**
 * Stricter limiter for login, registration and recovery endpoints, keyed by IP.
 * Account lockout (per account) is separate, see auth.service.ts.
 * Disabled in tests unless a limit is passed explicitly, so other tests are not throttled.
 */
export const makeAuthLimiter = (limit?: number) =>
  rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: limit ?? env.AUTH_RATE_LIMIT_MAX,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message,
    skip: () => env.NODE_ENV === "test" && limit === undefined,
  });
