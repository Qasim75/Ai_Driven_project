import type { CaseVerdict, ExecutionEngine, ExecutionLimits, Language, OutputComparison, RawExecution, ReferenceRunInput, ReferenceRunResult } from "./types";
import { Judge0Client } from "./judge0";
import { normalizeJudge0 } from "./verdict";
import { outputsMatch } from "./compare";
import { verifyLanguageMap, type LanguageConfig, type LanguageVerification } from "./languages";
import { PermanentExecutionError } from "./errors";

export interface CaseInput { id: string; input: string; expectedOutput: string }
export interface CaseResult { testCaseId: string; verdict: CaseVerdict; timeMs: number | null; memoryKb: number | null; stdout: string; stderr: string }
export interface CasesRun { compileError: string | null; results: CaseResult[] }

export interface Judge0EngineOptions {
  client: Judge0Client;
  languages: Record<Language, LanguageConfig>;
  /** Wall time = cpu × factor (+1 s), Judge0's way of catching sleeping/blocked programs. */
  wallFactor?: number;
  maxProcesses?: number;
  healthIntervalMs?: number;
  onHealthChange?: (available: boolean, detail: string) => void;
}

/**
 * Real execution engine backed by Judge0 CE. Code runs only inside Judge0's isolate sandbox;
 * nothing here (or in the API/worker) executes student code locally.
 */
export class Judge0ExecutionEngine implements ExecutionEngine {
  readonly name = "judge0";
  private available = false;
  private verified: LanguageVerification[] = [];
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly o: Judge0EngineOptions) {}

  isAvailable() { return this.available; }
  languageStatus() { return this.verified; }
  isLanguageUsable(l: Language) { return this.verified.find((v) => v.language === l)?.ok ?? false; }

  /** Reachability + language-id verification. Available = reachable and every mapped language verified. */
  async checkHealth(): Promise<boolean> {
    let detail = "ok";
    try {
      const installed = await this.o.client.languages();
      this.verified = verifyLanguageMap(this.o.languages, installed);
      const bad = this.verified.filter((v) => !v.ok);
      this.setAvailable(bad.length === 0, bad.length ? bad.map((b) => `${b.language}: ${b.problem}`).join("; ") : "ok");
      return this.available;
    } catch (e) {
      detail = (e as Error).message;
      this.setAvailable(false, detail);
      return false;
    }
  }
  private setAvailable(v: boolean, detail: string) {
    if (v !== this.available) this.o.onHealthChange?.(v, detail);
    this.available = v;
  }
  startHealthChecks() {
    void this.checkHealth();
    this.timer = setInterval(() => void this.checkHealth(), this.o.healthIntervalMs ?? 30_000);
    this.timer.unref?.();
  }
  stopHealthChecks() { if (this.timer) clearInterval(this.timer); }

  private toInputs(language: Language, source: string, stdins: string[], limits: ExecutionLimits) {
    const cfg = this.o.languages[language];
    if (!cfg) throw new PermanentExecutionError(`Unsupported language ${language}`);
    const cpu = limits.timeLimitMs / 1000;
    return stdins.map((stdin) => ({
      languageId: cfg.judge0Id, sourceCode: source, stdin,
      cpuTimeLimitSec: cpu, wallTimeLimitSec: Math.min(cpu * (this.o.wallFactor ?? 3) + 1, 30),
      memoryLimitKb: limits.memoryLimitMb * 1024, maxFileSizeKb: Math.max(limits.maxOutputKb, 64), maxProcesses: this.o.maxProcesses ?? 60,
    }));
  }

  /** One custom run (Run code). */
  async runOnce(language: Language, sourceCode: string, stdin: string, limits: ExecutionLimits, isCancelled?: () => Promise<boolean>): Promise<RawExecution> {
    const [r] = await this.o.client.runBatch(this.toInputs(language, sourceCode, [stdin], limits), isCancelled);
    return normalizeJudge0(r!, limits);
  }

  /** Runs against every case and compares outputs. A compilation error is reported once for all cases. */
  async runCases(language: Language, sourceCode: string, cases: CaseInput[], limits: ExecutionLimits, comparison: OutputComparison, opts: { stopOnFirstFailure?: boolean; isCancelled?: () => Promise<boolean> } = {}): Promise<CasesRun> {
    if (!cases.length) return { compileError: null, results: [] };
    const results: CaseResult[] = [];
    // stopOnFirstFailure: run one case at a time and skip the rest after a failure; otherwise batch everything.
    const chunks = opts.stopOnFirstFailure ? cases.map((c) => [c]) : [cases];
    let failed = false;
    for (const chunk of chunks) {
      if (failed) { for (const c of chunk) results.push({ testCaseId: c.id, verdict: "SKIPPED", timeMs: null, memoryKb: null, stdout: "", stderr: "" }); continue; }
      const raw = await this.o.client.runBatch(this.toInputs(language, sourceCode, chunk.map((c) => c.input), limits), opts.isCancelled);
      for (let i = 0; i < chunk.length; i++) {
        const n = normalizeJudge0(raw[i]!, limits);
        if (n.verdict === "COMPILATION_ERROR") {
          return { compileError: n.compileOutput || "Compilation failed", results: cases.map((c) => ({ testCaseId: c.id, verdict: "COMPILATION_ERROR", timeMs: null, memoryKb: null, stdout: "", stderr: "" })) };
        }
        const verdict: CaseVerdict = n.verdict === "OK" ? (outputsMatch(n.stdout, chunk[i]!.expectedOutput, comparison) ? "PASSED" : "WRONG_ANSWER") : n.verdict;
        results.push({ testCaseId: chunk[i]!.id, verdict, timeMs: n.timeMs, memoryKb: n.memoryKb, stdout: n.stdout, stderr: n.stderr });
        if (verdict !== "PASSED") failed = true;
      }
      if (!opts.stopOnFirstFailure) failed = false;
    }
    return { compileError: null, results };
  }

  /** Module 3 adapter contract: passed only if every case passes. Messages are safe (case numbers and verdicts only). */
  async runReference(input: ReferenceRunInput): Promise<ReferenceRunResult> {
    const run = await this.runCases(input.language, input.sourceCode, input.testCases, input.limits, "TRAILING_WHITESPACE");
    return summarizeReference(run, input.testCases.length);
  }
}

export function summarizeReference(run: CasesRun, total: number): ReferenceRunResult {
  if (run.compileError) return { passed: false, message: "Compilation error", cases: run.results.map((r) => ({ testCaseId: r.testCaseId, verdict: r.verdict })) };
  const failedIdx = run.results.map((r, i) => (r.verdict === "PASSED" ? -1 : i)).filter((i) => i >= 0);
  const passed = failedIdx.length === 0 && run.results.length === total && total > 0;
  const message = passed ? `All ${total} test cases passed` : `${total - failedIdx.length}/${total} passed; first failure: case ${failedIdx[0]! + 1} (${run.results[failedIdx[0]!]!.verdict.toLowerCase().replace(/_/g, " ")})`;
  return { passed, message, cases: run.results.map((r) => ({ testCaseId: r.testCaseId, verdict: r.verdict })) };
}
