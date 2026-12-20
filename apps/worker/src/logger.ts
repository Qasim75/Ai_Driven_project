import pino from "pino";

/** Logs ids, verdicts and counts only. Source code, stdin/stdout and test data are never logged. */
export const makeLogger = (level: string, pretty: boolean) =>
  pino({ level, base: { service: "worker" }, transport: pretty ? { target: "pino-pretty", options: { colorize: true } } : undefined });
export type Logger = ReturnType<typeof makeLogger>;
