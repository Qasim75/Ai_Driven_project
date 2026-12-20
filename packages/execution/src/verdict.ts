import type { RawExecution } from "./types";

/** Judge0 CE status ids (stable across 1.x). */
export const JUDGE0_STATUS = {
  IN_QUEUE: 1, PROCESSING: 2, ACCEPTED: 3, WRONG_ANSWER: 4, TIME_LIMIT_EXCEEDED: 5, COMPILATION_ERROR: 6,
  RUNTIME_SIGSEGV: 7, RUNTIME_SIGXFSZ: 8, RUNTIME_SIGFPE: 9, RUNTIME_SIGABRT: 10, RUNTIME_NZEC: 11, RUNTIME_OTHER: 12,
  INTERNAL_ERROR: 13, EXEC_FORMAT_ERROR: 14,
} as const;

export interface Judge0Result {
  status: { id: number; description: string };
  stdout: string | null;
  stderr: string | null;
  compile_output: string | null;
  message: string | null;
  time: string | null;
  memory: number | null;
  exit_code: number | null;
}

const MAX_KEEP = 64 * 1024;
const clip = (s: string | null) => (s ? (s.length > MAX_KEEP ? `${s.slice(0, MAX_KEEP)}\n…[truncated]` : s) : "");

/**
 * Maps a finished Judge0 result to our verdicts.
 * - We never send expected_output to Judge0; "Accepted" (3) just means the program ran and exited 0.
 *   Correctness is decided by compare.ts.
 * - Judge0 has no separate memory status: a run that used ≥ 95 % of the memory limit and was killed is reported as MLE.
 * - SIGXFSZ (8) = output/file size limit → OLE. Our own maxOutputKb check also yields OLE.
 */
export function normalizeJudge0(r: Judge0Result, limits: { memoryLimitMb: number; maxOutputKb: number }): RawExecution {
  const timeMs = r.time !== null && r.time !== undefined ? Math.round(Number(r.time) * 1000) : null;
  const memoryKb = r.memory ?? null;
  const base = { stdout: clip(r.stdout), stderr: clip(r.stderr), compileOutput: clip(r.compile_output), timeMs, memoryKb, exitCode: r.exit_code ?? null };
  const id = r.status?.id;
  const nearMemLimit = memoryKb !== null && memoryKb >= limits.memoryLimitMb * 1024 * 0.95;

  if (id === JUDGE0_STATUS.ACCEPTED || id === JUDGE0_STATUS.WRONG_ANSWER) {
    if ((r.stdout ?? "").length > limits.maxOutputKb * 1024) return { ...base, verdict: "OUTPUT_LIMIT_EXCEEDED", message: `Output larger than ${limits.maxOutputKb} KB` };
    return { ...base, verdict: "OK", message: "Ran successfully" };
  }
  if (id === JUDGE0_STATUS.TIME_LIMIT_EXCEEDED) return { ...base, verdict: "TIME_LIMIT_EXCEEDED", message: "Time limit exceeded" };
  if (id === JUDGE0_STATUS.COMPILATION_ERROR) return { ...base, verdict: "COMPILATION_ERROR", message: "Compilation failed" };
  if (id === JUDGE0_STATUS.RUNTIME_SIGXFSZ) return { ...base, verdict: "OUTPUT_LIMIT_EXCEEDED", message: "Output limit exceeded" };
  if (id !== undefined && id >= JUDGE0_STATUS.RUNTIME_SIGSEGV && id <= JUDGE0_STATUS.RUNTIME_OTHER) {
    if (nearMemLimit || /out ?of ?memory|MemoryError|bad_alloc|OutOfMemoryError|heap out of memory/i.test(r.stderr ?? "")) {
      return { ...base, verdict: "MEMORY_LIMIT_EXCEEDED", message: "Memory limit exceeded" };
    }
    const signal = r.status?.description?.match(/\(([^)]+)\)/)?.[1];
    return { ...base, verdict: "RUNTIME_ERROR", message: signal ? `Runtime error (${signal})` : "Runtime error" };
  }
  if (id === JUDGE0_STATUS.EXEC_FORMAT_ERROR) return { ...base, verdict: "RUNTIME_ERROR", message: "Runtime error (exec format)" };
  return { ...base, verdict: "INTERNAL_ERROR", message: "The execution service reported an internal error" };
}
