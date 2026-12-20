import { PermanentExecutionError, TransientExecutionError } from "./errors";
import { JUDGE0_STATUS, type Judge0Result } from "./verdict";

export interface Judge0Options {
  baseUrl: string;
  authToken?: string;
  authHeader?: string;
  /** Per HTTP request. */
  requestTimeoutMs?: number;
  /** Overall wait for a batch to finish. */
  pollTimeoutMs?: number;
  pollIntervalMs?: number;
  fetchImpl?: typeof fetch;
}

export interface Judge0SubmissionInput {
  languageId: number;
  sourceCode: string;
  stdin: string;
  cpuTimeLimitSec: number;
  wallTimeLimitSec: number;
  memoryLimitKb: number;
  maxFileSizeKb: number;
  maxProcesses: number;
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const unb64 = (s: string | null | undefined) => (s ? Buffer.from(s, "base64").toString("utf8") : null);
const FIELDS = "token,status,stdout,stderr,compile_output,message,time,memory,exit_code";

/**
 * Minimal Judge0 CE REST client (v1.13 API). Everything is base64-encoded both ways so arbitrary bytes survive.
 * Raw Judge0 responses and tokens never leave the execution layer.
 */
export class Judge0Client {
  private readonly o: Required<Omit<Judge0Options, "authToken" | "fetchImpl">> & Pick<Judge0Options, "authToken" | "fetchImpl">;
  constructor(opts: Judge0Options) {
    this.o = { authHeader: "X-Auth-Token", requestTimeoutMs: 10_000, pollTimeoutMs: 120_000, pollIntervalMs: 400, ...opts, baseUrl: opts.baseUrl.replace(/\/+$/, "") };
  }

  private async req<T>(path: string, init: RequestInit = {}): Promise<T> {
    const f = this.o.fetchImpl ?? fetch;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.o.requestTimeoutMs);
    let res: Response;
    try {
      res = await f(`${this.o.baseUrl}${path}`, {
        ...init, signal: ctrl.signal,
        headers: { "Content-Type": "application/json", ...(this.o.authToken ? { [this.o.authHeader]: this.o.authToken } : {}), ...(init.headers as Record<string, string> | undefined) },
      });
    } catch (e) {
      throw new TransientExecutionError(`Judge0 unreachable: ${(e as Error).name === "AbortError" ? "request timed out" : (e as Error).message}`);
    } finally { clearTimeout(timer); }
    if (res.status >= 500 || res.status === 429 || res.status === 503) throw new TransientExecutionError(`Judge0 responded ${res.status}`);
    if (res.status === 401 || res.status === 403) throw new PermanentExecutionError("Judge0 rejected the credentials (check JUDGE0_AUTH_TOKEN)");
    if (!res.ok) throw new PermanentExecutionError(`Judge0 rejected the request (${res.status})`);
    return (await res.json()) as T;
  }

  /** Lightweight reachability check. */
  async about(): Promise<{ version?: string }> { return this.req("/about"); }
  async languages(): Promise<{ id: number; name: string }[]> { return this.req("/languages"); }

  async createBatch(items: Judge0SubmissionInput[]): Promise<string[]> {
    const body = {
      submissions: items.map((i) => ({
        language_id: i.languageId, source_code: b64(i.sourceCode), stdin: b64(i.stdin),
        cpu_time_limit: i.cpuTimeLimitSec, wall_time_limit: i.wallTimeLimitSec, memory_limit: i.memoryLimitKb,
        max_file_size: i.maxFileSizeKb, max_processes_and_or_threads: i.maxProcesses, enable_network: false, number_of_runs: 1,
      })),
    };
    const out = await this.req<({ token?: string } & Record<string, unknown>)[]>("/submissions/batch?base64_encoded=true", { method: "POST", body: JSON.stringify(body) });
    if (!Array.isArray(out) || out.length !== items.length) throw new TransientExecutionError("Judge0 returned an unexpected batch response");
    return out.map((r, i) => {
      if (!r.token) throw new PermanentExecutionError(`Judge0 refused submission ${i + 1}: ${Object.keys(r).join(", ")}`);
      return r.token;
    });
  }

  async getBatch(tokens: string[]): Promise<Judge0Result[]> {
    const out = await this.req<{ submissions: (Judge0Result & { token: string })[] }>(`/submissions/batch?tokens=${tokens.join(",")}&base64_encoded=true&fields=${FIELDS}`);
    return out.submissions.map((s) => ({ ...s, stdout: unb64(s.stdout), stderr: unb64(s.stderr), compile_output: unb64(s.compile_output), message: unb64(s.message) }));
  }

  /** Submits and polls until every item has a final status (or the overall timeout passes → transient error). */
  async runBatch(items: Judge0SubmissionInput[], isCancelled?: () => Promise<boolean>): Promise<Judge0Result[]> {
    const results: Judge0Result[] = [];
    // Judge0's default batch maximum is 20.
    for (let start = 0; start < items.length; start += 20) {
      const tokens = await this.createBatch(items.slice(start, start + 20));
      const deadline = Date.now() + this.o.pollTimeoutMs;
      for (;;) {
        const r = await this.getBatch(tokens);
        if (r.every((x) => x.status && x.status.id > JUDGE0_STATUS.PROCESSING)) { results.push(...r); break; }
        if (Date.now() > deadline) throw new TransientExecutionError("Timed out waiting for Judge0 results");
        if (isCancelled && (await isCancelled())) throw new PermanentExecutionError("cancelled");
        await new Promise((res) => setTimeout(res, this.o.pollIntervalMs));
      }
    }
    return results;
  }
}
