/**
 * TEST DOUBLE ONLY. A tiny HTTP server that speaks Judge0 CE's REST API (same endpoints, fields, base64 and
 * status ids) so the client, worker and pipeline can be tested without a real Judge0. It does NOT run code:
 * programs are scripts of directives (e.g. "@sum", "@tle"). Never used by the application at runtime.
 * Real execution is verified by tests/judge0.real.test.ts against an actual Judge0 instance.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";

const LANGS = [
  { id: 50, name: "C (GCC 9.2.0)" }, { id: 54, name: "C++ (GCC 9.2.0)" }, { id: 62, name: "Java (OpenJDK 13.0.1)" },
  { id: 63, name: "JavaScript (Node.js 12.14.0)" }, { id: 71, name: "Python (3.8.1)" },
];
const STATUS: Record<number, string> = { 1: "In Queue", 2: "Processing", 3: "Accepted", 5: "Time Limit Exceeded", 6: "Compilation Error", 7: "Runtime Error (SIGSEGV)", 8: "Runtime Error (SIGXFSZ)", 11: "Runtime Error (NZEC)", 12: "Runtime Error (Other)", 13: "Internal Error" };
const b64 = (s: string) => Buffer.from(s).toString("base64");
const unb64 = (s: string) => Buffer.from(s ?? "", "base64").toString("utf8");

interface Sub { token: string; result: Record<string, unknown>; pollsLeft: number }

export interface FakeJudge0 {
  url: string;
  /** Every submission body received (decoded), for assertions. */
  received: { language_id: number; source: string; stdin: string; raw: Record<string, unknown> }[];
  mode: { down?: boolean; error500?: boolean; slowPolls?: number; languages?: { id: number; name: string }[] };
  requests: number;
  close(): Promise<void>;
}

function execute(source: string, stdin: string, memLimitKb: number) {
  const has = (d: string) => source.includes(d);
  const out = (stdout: string, status = 3, extra: Record<string, unknown> = {}) => ({ status: { id: status, description: STATUS[status] }, stdout: b64(stdout), stderr: null, compile_output: null, message: null, time: "0.012", memory: 3100, exit_code: status === 3 ? 0 : 1, ...extra });
  if (has("@compile_error")) return out("", 6, { stdout: null, compile_output: b64("main.c:1:1: error: expected ';' before '}' token"), time: null, memory: null });
  if (has("@runtime_error")) return out("", 11, { stderr: b64("Traceback: ZeroDivisionError"), exit_code: 1 });
  if (has("@tle")) return out("", 5, { time: "2.001" });
  if (has("@mle")) return out("", 12, { memory: memLimitKb });
  if (has("@ole")) return out("", 8);
  if (has("@internal")) return out("", 13);
  if (has("@echo")) return out(stdin);
  if (has("@sum")) return out(`${(stdin.match(/-?\d+/g) ?? []).reduce((s, n) => s + Number(n), 0)}\n`);
  if (has("@wrong")) return out("42\n");
  const m = source.match(/@print (.*)/);
  return out(m ? `${m[1]!.replace(/\\n/g, "\n")}` : "");
}

export async function startFakeJudge0(opts: { authToken?: string } = {}): Promise<FakeJudge0> {
  const subs = new Map<string, Sub>();
  let n = 0;
  const state: FakeJudge0 = { url: "", received: [], mode: {}, requests: 0, close: async () => undefined };
  const server = http.createServer(async (req, res) => {
    state.requests++;
    if (state.mode.down) { req.socket.destroy(); return; }
    const send = (code: number, body: unknown) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    if (state.mode.error500) return send(500, { error: "boom" });
    if (opts.authToken && req.headers["x-auth-token"] !== opts.authToken) return send(401, { error: "Authentication failed" });
    const url = new URL(req.url!, "http://x");
    if (req.method === "GET" && url.pathname === "/about") return send(200, { version: "1.13.1-fake" });
    if (req.method === "GET" && url.pathname === "/languages") return send(200, state.mode.languages ?? LANGS);
    if (req.method === "POST" && url.pathname === "/submissions/batch") {
      const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      const tokens = body.submissions.map((s: Record<string, unknown>) => {
        const source = unb64(s.source_code as string), stdin = unb64(s.stdin as string);
        state.received.push({ language_id: s.language_id as number, source, stdin, raw: s });
        if (!LANGS.some((l) => l.id === s.language_id)) return { language_id: ["language with id does not exist"] };
        const token = `tok-${++n}`;
        subs.set(token, { token, result: execute(source, stdin, s.memory_limit as number), pollsLeft: state.mode.slowPolls ?? 0 });
        return { token };
      });
      return send(201, tokens);
    }
    if (req.method === "GET" && url.pathname === "/submissions/batch") {
      const tokens = (url.searchParams.get("tokens") ?? "").split(",");
      return send(200, { submissions: tokens.map((t) => {
        const s = subs.get(t);
        if (!s) return { token: t, status: { id: 13, description: "Internal Error" } };
        if (s.pollsLeft > 0) { s.pollsLeft--; return { token: t, status: { id: 2, description: "Processing" }, stdout: null, stderr: null, compile_output: null, message: null, time: null, memory: null, exit_code: null }; }
        return { token: t, ...s.result };
      }) });
    }
    send(404, { error: "not found" });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  state.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  state.close = () => new Promise((r) => server.close(() => r()));
  return state;
}
