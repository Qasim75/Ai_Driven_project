import { CheckCircle2, CircleDashed, Clock, Cpu, Loader2, XCircle } from "lucide-react";
import type { SubmissionStatus } from "@vn/shared";
import type { CaseVerdict } from "@/lib/types";
import { Badge } from "@/components/ui/badge";

export const isPending = (s: string) => s === "QUEUED" || s === "RUNNING";

const STATUS: Record<SubmissionStatus, { label: string; tone: "ok" | "bad" | "warn" | "muted" | "violet" }> = {
  QUEUED: { label: "Queued", tone: "muted" }, RUNNING: { label: "Running", tone: "violet" }, ACCEPTED: { label: "Accepted", tone: "ok" },
  WRONG_ANSWER: { label: "Wrong answer", tone: "bad" }, COMPILATION_ERROR: { label: "Compilation error", tone: "bad" }, RUNTIME_ERROR: { label: "Runtime error", tone: "bad" },
  TIME_LIMIT_EXCEEDED: { label: "Time limit exceeded", tone: "warn" }, MEMORY_LIMIT_EXCEEDED: { label: "Memory limit exceeded", tone: "warn" },
  OUTPUT_LIMIT_EXCEEDED: { label: "Output limit exceeded", tone: "warn" }, INTERNAL_ERROR: { label: "Judge error", tone: "muted" }, CANCELLED: { label: "Cancelled", tone: "muted" },
};
/** For runs, ACCEPTED just means "finished normally". */
export function StatusBadge({ status, run }: { status: SubmissionStatus; run?: boolean }) {
  const s = STATUS[status] ?? { label: status, tone: "muted" as const };
  return <Badge tone={s.tone} data-testid="status-badge">{isPending(status) && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}{run && status === "ACCEPTED" ? "Finished" : s.label}</Badge>;
}

const VERDICT: Record<CaseVerdict, { label: string; cls: string }> = {
  PASSED: { label: "Passed", cls: "text-ok" }, WRONG_ANSWER: { label: "Wrong answer", cls: "text-bad" }, COMPILATION_ERROR: { label: "Compile error", cls: "text-bad" },
  RUNTIME_ERROR: { label: "Runtime error", cls: "text-bad" }, TLE: { label: "Time limit", cls: "text-warn" }, MLE: { label: "Memory limit", cls: "text-warn" },
  OLE: { label: "Output limit", cls: "text-warn" }, INTERNAL_ERROR: { label: "Judge error", cls: "text-text-muted" }, SKIPPED: { label: "Skipped", cls: "text-text-muted" },
};
export function VerdictLabel({ v }: { v: CaseVerdict }) {
  const x = VERDICT[v] ?? { label: v, cls: "" };
  const Icon = v === "PASSED" ? CheckCircle2 : v === "SKIPPED" || v === "INTERNAL_ERROR" ? CircleDashed : XCircle;
  return <span className={`inline-flex items-center gap-1 ${x.cls}`}><Icon className="h-3.5 w-3.5" aria-hidden />{x.label}</span>;
}

export const fmtMs = (ms: number | null | undefined) => (ms === null || ms === undefined ? "—" : `${ms} ms`);
export const fmtKb = (kb: number | null | undefined) => (kb === null || kb === undefined ? "—" : kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`);

export function Metrics({ timeMs, memoryKb }: { timeMs: number | null; memoryKb: number | null }) {
  return (
    <span className="inline-flex gap-3 font-mono text-xs text-text-muted">
      <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden />{fmtMs(timeMs)}</span>
      <span className="inline-flex items-center gap-1"><Cpu className="h-3.5 w-3.5" aria-hidden />{fmtKb(memoryKb)}</span>
    </span>
  );
}

export function OutputBlock({ label, text, tone }: { label: string; text: string | null | undefined; tone?: "bad" }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 font-mono text-[11px] uppercase tracking-wider text-text-muted">{label}</p>
      <pre className={`max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-ink-line bg-ink/70 p-3 font-mono text-xs ${tone === "bad" ? "text-bad" : ""}`}>{text ? text : <span className="text-text-muted">(empty)</span>}</pre>
    </div>
  );
}

/** Random key so a double click or a retried request doesn't create two submissions. */
export function newIdempotencyKey() {
  const c = globalThis.crypto as Crypto | undefined;
  return c?.randomUUID ? c.randomUUID() : `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}
