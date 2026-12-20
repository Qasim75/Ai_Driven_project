import type { Language } from "@vn/shared";

/**
 * Seam between Module 3 (reference validation, publishing) and the Module 4 execution engine.
 * Module 4 implements this interface (Judge0 behind a BullMQ worker) and registers it with setExecutionEngine().
 */
export interface ReferenceRunInput {
  language: Language;
  sourceCode: string;
  testCases: { id: string; input: string; expectedOutput: string }[];
  limits: { timeLimitMs: number; memoryLimitMb: number; maxOutputKb: number };
}

export interface ReferenceRunResult {
  /** true only if every test case produced the expected output within limits. */
  passed: boolean;
  message: string;
  cases: { testCaseId: string; verdict: string }[];
}

export interface ExecutionEngine {
  readonly name: string;
  isAvailable(): boolean;
  runReference(input: ReferenceRunInput): Promise<ReferenceRunResult>;
}

export class ExecutionEngineUnavailableError extends Error {
  constructor() { super("The execution engine is not available yet (planned for Module 4)."); }
}

/** Default in Module 3: there is no engine, so nothing can be reported as passed. */
class UnavailableExecutionEngine implements ExecutionEngine {
  readonly name = "none";
  isAvailable() { return false; }
  async runReference(): Promise<ReferenceRunResult> { throw new ExecutionEngineUnavailableError(); }
}

let engine: ExecutionEngine = new UnavailableExecutionEngine();
export const getExecutionEngine = () => engine;
/** Module 4 calls this at startup. Tests use it to exercise the validated-publish path. */
export function setExecutionEngine(e: ExecutionEngine) { engine = e; }
export function resetExecutionEngine() { engine = new UnavailableExecutionEngine(); }
