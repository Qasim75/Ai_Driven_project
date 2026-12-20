import { useState } from "react";
import { RefreshCw, Users } from "lucide-react";
import { LANGUAGE_INFO, type Language, type SubmissionStatus } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { Metrics, OutputBlock, StatusBadge, VerdictLabel } from "@/components/execution/bits";
import { LazyCodeEditor } from "@/components/code/LazyCodeEditor";
import type { CaseVerdict } from "@/lib/types";

interface Results {
  problems: { problemId: string; title: string; marks: number }[]; totalMarks: number;
  rows: { student: { id: string; name: string; email: string }; assignmentStatus: string; attempt: { startedAt: string; deadlineAt: string; completedAt: string | null; status: string } | null;
    scores: { problemId: string; score: number | null; graded: number }[]; total: number | null; submissions: number }[];
}
interface Sub { id: string; studentId: string; student?: { name: string }; problemId: string; attemptNumber: number; language: Language; status: SubmissionStatus; passedCount: number; totalCount: number; score: number | null; totalMarks: number; executionTimeMs: number | null; memoryKb: number | null; submittedAt: string }
interface SubDetail extends Sub { sourceCode: string; errorMessage: string | null; problemTitle: string; results: { ordinal: number; isHidden: boolean; weight: number; status: CaseVerdict; executionTimeMs: number | null; memoryKb: number | null }[] }

/** Teacher view of a test's scores and submissions (owner or admin only; enforced by the API). */
export function TestResultsTab({ testId }: { testId: string }) {
  const { data, error, loading, reload } = useApi<Results>(`/teacher/tests/${testId}/results`);
  const [student, setStudent] = useState<string | null>(null);
  const subs = useApi<{ items: Sub[] }>(student ? `/teacher/tests/${testId}/submissions?studentId=${student}` : null);
  const [detail, setDetail] = useState<SubDetail | null>(null);
  const openDetail = async (id: string) => setDetail((await api<{ submission: SubDetail }>(`/teacher/submissions/${id}`)).submission);

  if (loading && !data) return <LoadingState label="Loading results…" />;
  if (error || !data) return <ErrorState message={error ?? "Couldn't load results"} onRetry={reload} />;
  if (!data.rows.length) return <EmptyState icon={Users} title="No students yet">Assign students to see their scores here.</EmptyState>;
  const title = (pid: string) => data.problems.find((p) => p.problemId === pid)?.title ?? pid;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><p className="text-sm text-text-muted">Scores update as submissions are graded. Total: {data.totalMarks} marks.</p><Button size="sm" variant="ghost" onClick={reload}><RefreshCw className="h-4 w-4" />Refresh</Button></div>
      <div className="overflow-x-auto rounded-xl border border-ink-line">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-ink-raised/50 text-left font-mono text-[11px] uppercase tracking-wider text-text-muted">
            <tr><th className="px-3 py-2">Student</th><th className="px-3">Attempt</th>{data.problems.map((p, i) => <th key={p.problemId} className="px-3" title={p.title}>{String.fromCharCode(65 + i)} /{p.marks}</th>)}<th className="px-3">Total</th><th className="px-3">Subs</th></tr>
          </thead>
          <tbody className="divide-y divide-ink-line">
            {data.rows.map((r) => (
              <tr key={r.student.id} className="cursor-pointer hover:bg-ink-raised/30" onClick={() => setStudent(r.student.id)}>
                <td className="px-3 py-2"><div className="font-medium">{r.student.name}</div><div className="text-xs text-text-muted">{r.student.email}</div></td>
                <td className="px-3 font-mono text-xs">{r.attempt ? r.attempt.status.replace("_", " ").toLowerCase() : r.assignmentStatus === "JOINED" ? "not started" : "not joined"}</td>
                {r.scores.map((s) => <td key={s.problemId} className="px-3 font-mono text-xs">{s.score ?? "—"}</td>)}
                <td className="px-3 font-mono text-sm text-violet-lav">{r.total ?? "—"}</td>
                <td className="px-3 font-mono text-xs">{r.submissions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {student && (
        <section className="rounded-xl border border-ink-line p-3">
          <p className="mb-2 text-sm font-medium">Submissions by {data.rows.find((r) => r.student.id === student)?.student.name}</p>
          {subs.loading ? <LoadingState label="Loading…" /> : !subs.data?.items.length ? <p className="text-sm text-text-muted">No submissions.</p> : (
            <ul className="divide-y divide-ink-line text-sm">
              {subs.data.items.map((s) => (
                <li key={s.id}><button type="button" onClick={() => void openDetail(s.id)} className="flex w-full flex-wrap items-center gap-3 py-2 text-left hover:text-violet-lav">
                  <span className="font-mono text-xs text-text-muted">#{s.attemptNumber}</span><span className="min-w-0 truncate">{title(s.problemId)}</span><StatusBadge status={s.status} />
                  <span className="font-mono text-xs">{LANGUAGE_INFO[s.language].label}</span><span className="font-mono text-xs">{s.passedCount}/{s.totalCount}</span>
                  {s.score !== null && <span className="font-mono text-xs text-violet-lav">{s.score}/{s.totalMarks}</span>}
                  <span className="ml-auto text-xs text-text-muted">{new Date(s.submittedAt).toLocaleString()}</span>
                </button></li>
              ))}
            </ul>
          )}
        </section>
      )}
      <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} title={detail ? `${detail.problemTitle} · #${detail.attemptNumber}` : ""}>
        {detail && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3"><StatusBadge status={detail.status} /><span className="font-mono text-sm">{detail.passedCount}/{detail.totalCount}</span>{detail.score !== null && <span className="font-mono text-sm text-violet-lav">{detail.score}/{detail.totalMarks}</span>}<Metrics timeMs={detail.executionTimeMs} memoryKb={detail.memoryKb} /></div>
            {detail.errorMessage && <OutputBlock label="Message" text={detail.errorMessage} tone="bad" />}
            <div className="flex flex-wrap gap-2 text-xs">{detail.results.map((r) => <span key={r.ordinal} className="rounded border border-ink-line px-1.5 py-0.5">{r.isHidden ? "H" : "P"}{r.ordinal} <VerdictLabel v={r.status} /></span>)}</div>
            <LazyCodeEditor language={detail.language} value={detail.sourceCode} onChange={() => undefined} readOnly height="280px" ariaLabel="Submitted code" />
          </div>
        )}
      </Dialog>
    </div>
  );
}
