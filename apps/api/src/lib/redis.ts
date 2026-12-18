import Redis from "ioredis";
import { env } from "../config/env";
import { logger } from "./logger";

/**
 * Shared Redis connection. Used now for health checks; future modules reuse it
 * for BullMQ queues (code execution, AI judge jobs, email) and caching.
 * maxRetriesPerRequest: null is what BullMQ requires.
 */
export const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
redis.on("error", (err) => logger.warn({ err: err.message }, "redis error"));
