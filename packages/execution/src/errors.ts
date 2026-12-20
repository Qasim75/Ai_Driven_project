/** Infrastructure problem worth retrying (Judge0 unreachable, 5xx, timeouts). */
export class TransientExecutionError extends Error {
  readonly transient = true;
  constructor(message: string) { super(message); this.name = "TransientExecutionError"; }
}
/** Permanent problem (bad configuration, unsupported language). Retrying won't help. */
export class PermanentExecutionError extends Error {
  readonly transient = false;
  constructor(message: string) { super(message); this.name = "PermanentExecutionError"; }
}
export const isTransient = (e: unknown) => (e as { transient?: boolean })?.transient === true;
