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
}

export function createApp(opts: AppOptions = {}) {
  const app = express();
  app.disable("x-powered-by");
  if (env.TRUST_PROXY) app.set("trust proxy", 1);

  app.use(helmet());
  app.use(cors({ origin: corsOrigins, credentials: true, allowedHeaders: ["Content-Type", CSRF_HEADER] }));
  const json = express.json({ limit: "100kb" });
  // CSV import routes parse their own larger bodies.
  app.use((req, res, next) => (req.path.startsWith("/api/v1/users/import/") ? next() : json(req, res, next)));
  app.use(cookieParser());
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/api/v1/health" } }));

  const v1 = express.Router();
  v1.use("/health", healthRouter);
  v1.use(makeApiLimiter());
  v1.use(csrfGuard);
  v1.use("/auth", authRouter(makeAuthLimiter(opts.authRateLimit)));
  v1.use("/account", accountRouter);
  v1.use("/student", studentRouter);
  v1.use("/teacher", teacherRouter);
  v1.use("/users", usersRouter);
  v1.use("/admin", adminRouter);
  app.use("/api/v1", v1);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
