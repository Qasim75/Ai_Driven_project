/**
 * Seam between Module 3 (reference validation, publishing) and the execution engine.
 * Module 4 registers the real Judge0 engine with setExecutionEngine() at API startup (server.ts).
 * The types live in @vn/execution so the API and the worker share one contract.
 */
import type { ExecutionEngine } from "@vn/execution";
export type { ExecutionEngine, ReferenceRunInput, ReferenceRunResult } from "@vn/execution";

export class ExecutionEngineUnavailableError extends Error {
  constructor() { super("The execution engine is not available."); }
}

/** Default when no engine is configured: nothing can be reported as passed. */
class UnavailableExecutionEngine implements ExecutionEngine {
  readonly name = "none";
  isAvailable() { return false; }
  async runReference(): Promise<never> { throw new ExecutionEngineUnavailableError(); }
}

let engine: ExecutionEngine = new UnavailableExecutionEngine();
export const getExecutionEngine = () => engine;
export function setExecutionEngine(e: ExecutionEngine) { engine = e; }
export function resetExecutionEngine() { engine = new UnavailableExecutionEngine(); }

/** Per-language availability when the engine can tell (the Judge0 engine verifies ids against /languages). */
export const isLanguageUsable = (language: string) => {
  const e = engine as ExecutionEngine & { isLanguageUsable?: (l: string) => boolean };
  return e.isAvailable() && (e.isLanguageUsable ? e.isLanguageUsable(language) : true);
};
