import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { CSRF_HEADER } from "@vn/shared";
import { env, corsOrigins } from "./config/env";
import { logger } from "./lib/logger";
import { makeApiLimiter, makeAuthLimiter } from "./middleware/rateLimit";
import { csrfGuard } from "./middleware/csrf";
import { errorHandler, notFoundHandler } from "./middleware/error";
import { healthRouter } from "./modules/health/health.routes";
import { authRouter } from "./modules/auth/auth.routes";
import { accountRouter } from "./modules/account/account.routes";
import { studentRouter } from "./modules/student/student.routes";
import { teacherRouter } from "./modules/teacher/teacher.routes";
import { usersRouter } from "./modules/users/users.routes";
import { adminRouter } from "./modules/admin-settings/admin.routes";

export interface AppOptions {
  /** Override the auth rate limit (tests use a small value to exercise it). */
  authRateLimit?: number;
  /** Override the limit for sensitive operations: test joining, test-case import, reference validation. */
  sensitiveRateLimit?: number;
}

export function createApp(opts: AppOptions = {}) {
  const app = express();
  app.disable("x-powered-by");
  if (env.TRUST_PROXY) app.set("trust proxy", 1);

  app.use(helmet());
  app.use(cors({ origin: corsOrigins, credentials: true, allowedHeaders: ["Content-Type", CSRF_HEADER, "Idempotency-Key"] }));
  const json = express.json({ limit: "100kb" });
  // Authoring bodies (statements, test cases, source code) and test-case imports need more room.
  const authoringJson = express.json({ limit: "2mb" });
  const importJson = express.json({ limit: "8mb" });
  const executionJson = express.json({ limit: "512kb" });
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/v1/users/import/")) return next(); // user CSV routes parse their own bodies
    if (/^\/api\/v1\/teacher\/problems\/[^/]+\/test-cases\/import$/.test(req.path)) return importJson(req, res, next);
    if (req.path.startsWith("/api/v1/teacher/")) return authoringJson(req, res, next);
    if (req.path === "/api/v1/student/runs" || req.path === "/api/v1/student/submissions") return executionJson(req, res, next); // source code up to 100k chars
    return json(req, res, next);
  });
  app.use(cookieParser());
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/api/v1/health" } }));

  const v1 = express.Router();
  v1.use("/health", healthRouter);
  v1.use(makeApiLimiter());
  v1.use(csrfGuard);
  v1.use("/auth", authRouter(makeAuthLimiter(opts.authRateLimit)));
  v1.use("/account", accountRouter);
  const sensitive = makeAuthLimiter(opts.sensitiveRateLimit);
  v1.use("/student", studentRouter(sensitive));
  v1.use("/teacher", teacherRouter(sensitive));
  v1.use("/users", usersRouter);
  v1.use("/admin", adminRouter);
  app.use("/api/v1", v1);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
