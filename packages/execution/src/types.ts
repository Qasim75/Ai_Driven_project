/** Internal language enum (mirrors Prisma `Language`). */
export type Language = "PYTHON" | "C" | "CPP" | "JAVA" | "JAVASCRIPT";
export const LANGUAGE_LIST: Language[] = ["PYTHON", "C", "CPP", "JAVA", "JAVASCRIPT"];

export type OutputComparison = "EXACT" | "TRAILING_WHITESPACE" | "TOKENS";

/** Normalised verdict for one execution against one input. */
export type CaseVerdict =
  | "PASSED" | "WRONG_ANSWER" | "COMPILATION_ERROR" | "RUNTIME_ERROR" | "TIME_LIMIT_EXCEEDED"
  | "MEMORY_LIMIT_EXCEEDED" | "OUTPUT_LIMIT_EXCEEDED" | "INTERNAL_ERROR" | "SKIPPED";

export interface ExecutionLimits { timeLimitMs: number; memoryLimitMb: number; maxOutputKb: number }

/** Outcome of running a program once (no comparison yet). */
export interface RawExecution {
  verdict: Exclude<CaseVerdict, "PASSED" | "WRONG_ANSWER" | "SKIPPED"> | "OK";
  stdout: string;
  stderr: string;
  compileOutput: string;
  timeMs: number | null;
  memoryKb: number | null;
  exitCode: number | null;
  /** Safe, generic description (never contains stdin/stdout). */
  message: string;
}

// ----- Module 3 adapter contract (kept structurally identical) -----
export interface ReferenceRunInput {
  language: Language;
  sourceCode: string;
  testCases: { id: string; input: string; expectedOutput: string }[];
  limits: ExecutionLimits;
}
export interface ReferenceRunResult {
  passed: boolean;
  message: string;
  cases: { testCaseId: string; verdict: string }[];
}
export interface ExecutionEngine {
  readonly name: string;
  isAvailable(): boolean;
  runReference(input: ReferenceRunInput): Promise<ReferenceRunResult>;
}
