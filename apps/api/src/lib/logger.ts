import pino from "pino";
import { env } from "../config/env";

export const logger = pino({
  level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL,
  // Credentials and tokens must never reach logs.
  redact: {
    paths: [
      "req.headers.cookie", "req.headers.authorization", 'res.headers["set-cookie"]',
      "*.password", "*.passwordHash", "*.token", "*.newPassword", "*.currentPassword", "*.confirmPassword",
    ],
    censor: "[redacted]",
  },
  transport: env.NODE_ENV === "development" ? { target: "pino-pretty", options: { colorize: true } } : undefined,
});

/** a***@example.edu – for log lines that must reference a recipient. */
export const maskEmail = (email: string) => email.replace(/^(.).*(@.*)$/, "$1***$2");
