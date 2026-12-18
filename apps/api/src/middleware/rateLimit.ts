import rateLimit from "express-rate-limit";
import { env } from "../config/env";

const common = { windowMs: env.RATE_LIMIT_WINDOW_MS, standardHeaders: "draft-7" as const, legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many requests, please try again later" } } };

/** In-memory store: fine for a single API instance. Swap to a Redis store when scaling horizontally. */
export const apiLimiter = rateLimit({ ...common, limit: env.RATE_LIMIT_MAX });
export const authLimiter = rateLimit({ ...common, limit: env.AUTH_RATE_LIMIT_MAX, skip: () => env.NODE_ENV === "test" });
