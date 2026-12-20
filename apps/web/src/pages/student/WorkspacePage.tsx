import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, History, Play, RotateCcw, Send, Square, Timer } from "lucide-react";
import { LANGUAGE_INFO, LANGUAGES, type Language } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import { usePolling } from "@/hooks/usePolling";
import { fmtRemaining, useServerRemaining } from "@/hooks/useServerClock";
import { api, ApiRequestError } from "@/lib/api";
import type { AttemptDto, StudentProblem, StudentRun, SubmissionDetail, SubmissionSummary } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { LazyCodeEditor } from "@/components/code/LazyCodeEditor";
import { isPending, Metrics, newIdempotencyKey, OutputBlock, StatusBadge, VerdictLabel } from "@/components/execution/bits";
import { STUBS } from "@/pages/teacher/problems/CodePanels";
import { cn } from "@/lib/cn";

type Panel = "input" | "output" | "result" | "history";
const draftKey = (problemId: string | null, lang: Language) => `vn:draft:${problemId ?? "scratch"}:${lang}`;
const loadDraft = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const saveDraft = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable: keep in memory */ } };

/**
 * Coding workspace: Monaco editor, Run (custom input, never graded) and Submit (graded against all test cases).
 * Results arrive asynchronously; the page polls until the job finishes. In a test, the timer uses the server clock.
 */
export default function WorkspacePage() {
  const toast = useToast();
  const [search] = useSearchParams();
  const problemId = search.get("problem");
  const testId = search.get("testId");
  const { data } = useApi<{ problem: StudentProblem }>(problemId ? `/student/problems/${problemId}${testId ? `?testId=${encodeURIComponent(testId)}` : ""}` : null);
  const p = data?.problem;
  const attemptQ = useApi<{ attempt: AttemptDto | null; serverTime: string }>(testId ? `/student/tests/${testId}/attempt` : null);
  const attempt = attemptQ.data?.attempt ?? null;
  const remaining = useServerRemaining(attempt?.status === "IN_PROGRESS" ? attempt.deadlineAt : null, attemptQ.data?.serverTime);
  const timeUp = attempt ? attempt.status !== "IN_PROGRESS" || (remaining !== null && remaining <= 0) : false;

  const languages: Language[] = p ? p.languages : [...LANGUAGES];
  const [lang, setLang] = useState<Language>((search.get("lang") as Language) || "PYTHON");
  const [code, setCode] = useState<Partial<Record<Language, string>>>({});
  const [stdin, setStdin] = useState("");
  const [panel, setPanel] = useState<Panel>("input");
  const [run, setRun] = useState<StudentRun | null>(null);
  const [sub, setSub] = useState<SubmissionDetail | SubmissionSummary | null>(null);
  const [history, setHistory] = useState<SubmissionSummary[]>([]);
  const [busy, setBusy] = useState<"run" | "submit" | "cancel" | null>(null);
  const [execError, setExecError] = useState<string | null>(null);

  useEffect(() => {
    if (!p) return;
    const starters = Object.fromEntries(p.starterCode.map((s) => [s.language, s.sourceCode])) as Partial<Record<Language, string>>;
    // A saved draft (this browser) wins over the starter code, so a refresh doesn't lose work.
    setCode(Object.fromEntries(p.languages.map((l) => [l, loadDraft(draftKey(p.id, l)) ?? starters[l] ?? ""])));
    if (!p.languages.includes(lang)) setLang(p.languages[0] ?? "PYTHON");
    if (p.examples[0] && !stdin) setStdin(p.examples[0].input);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);
  const starter = p?.starterCode.find((s) => s.language === lang);
  const current = code[lang] ?? (p ? "" : loadDraft(draftKey(null, lang)) ?? STUBS[lang]);
  const setCurrent = (v: string) => { setCode((c) => ({ ...c, [lang]: v })); saveDraft(draftKey(problemId, lang), v); };

  const loadHistory = useCallback(async () => {
    if (!problemId) return;
    const r = await api<{ items: SubmissionSummary[] }>(`/student/submissions?problemId=${problemId}${testId ? `&testId=${testId}` : ""}&pageSize=20`);
    setHistory(testId ? r.items : r.items.filter((s) => !s.testId));
  }, [problemId, testId]);
  useEffect(() => { void loadHistory().catch(() => undefined); }, [loadHistory]);

  // ----- polling -----
  usePolling(Boolean(run && isPending(run.status)), async () => {
    const r = await api<{ run: StudentRun }>(`/student/runs/${run!.id}`);
    setRun(r.run);
  }, 800);
  usePolling(Boolean(sub && isPending(sub.status)), async () => {
    const r = await api<{ submission: SubmissionDetail }>(`/student/submissions/${sub!.id}`);
    setSub(r.submission);
    if (!isPending(r.submission.status)) { void loadHistory(); if (testId) attemptQ.reload(); }
  }, 1000);

  const explain = (e: unknown) => {
    const msg = e instanceof ApiRequestError ? e.message : "Something went wrong.";
    setExecError(msg);
    toast(msg, "error");
  };

  async function doRun() {
    setBusy("run"); setExecError(null); setPanel("output");
    try {
      const r = await api<{ run: StudentRun }>("/student/runs", { method: "POST", json: { language: lang, sourceCode: current, stdin, ...(problemId ? { problemId } : {}), ...(testId ? { testId } : {}) } });
      setRun(r.run);
    } catch (e) { explain(e); } finally { setBusy(null); }
  }
  async function cancelRun() {
    if (!run) return;
    setBusy("cancel");
    try { setRun((await api<{ run: StudentRun }>(`/student/runs/${run.id}`, { method: "DELETE" })).run); }
    catch (e) { toast((e as Error).message, "info"); } finally { setBusy(null); }
  }
  async function doSubmit() {
    if (!problemId) return;
    setBusy("submit"); setExecError(null); setPanel("result");
    try {
      const r = await api<{ submission: SubmissionSummary }>("/student/submissions", {
        method: "POST", headers: { "Idempotency-Key": newIdempotencyKey() }, json: { problemId, language: lang, sourceCode: current, ...(testId ? { testId } : {}) },
      });
      setSub(r.submission);
      void loadHistory();
    } catch (e) { explain(e); } finally { setBusy(null); }
  }
  async function openSubmission(id: string) {
    setPanel("result");
    try { setSub((await api<{ submission: SubmissionDetail }>(`/student/submissions/${id}`)).submission); } catch (e) { explain(e); }
  }
  function resetToStarter() {
    const s = p?.starterCode.find((x) => x.language === lang)?.sourceCode ?? STUBS[lang];
    setCurrent(s);
  }

  const used = attempt?.maxSubmissionsPerProblem ? history.filter((h) => h.status !== "INTERNAL_ERROR" && h.status !== "CANCELLED").length : null;
  const limitReached = attempt?.maxSubmissionsPerProblem != null && used !== null && used >= attempt.maxSubmissionsPerProblem;
  const submitBlocked = !problemId || (testId ? !attempt || timeUp || limitReached : false);
  const submitTitle = !problemId ? "Open a problem to submit" : testId && !attempt ? "Start the test first" : timeUp ? "Time is up" : limitReached ? "Submission limit reached" : undefined;
  const problemScore = attempt?.problems.find((x) => x.problemId === problemId);
  const countdown = fmtRemaining(remaining);
  const tabs = useMemo(() => [
    { key: "input" as const, label: "Custom input" },
    { key: "output" as const, label: "Output", badge: run && isPending(run.status) ? "…" : undefined },
    ...(problemId ? [{ key: "result" as const, label: "Submission", badge: sub && isPending(sub.status) ? "…" : undefined }, { key: "history" as const, label: "History", icon: History, badge: history.length || undefined }] : []),
  ], [run, sub, history.length, problemId]);

  return (
    <div className="min-w-0 space-y-4">
      {p && <Link to={`/student/problems/${p.id}${testId ? `?testId=${testId}` : ""}`} className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-violet-lav"><ArrowLeft className="h-4 w-4" />{p.title}</Link>}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 truncate text-2xl font-semibold">{p ? p.title : "Workspace"}</h1>
        {!p && <Badge tone="muted">Scratchpad · runs only</Badge>}
        {testId && attempt && (
          <Badge tone={timeUp ? "bad" : remaining !== null && remaining < 5 * 60_000 ? "warn" : "violet"} aria-live="polite" data-testid="attempt-timer">
            <Timer className="h-3 w-3" aria-hidden />{timeUp ? "Time is up" : countdown ?? "…"}
          </Badge>
        )}
        {problemScore && <span className="font-mono text-xs text-text-muted">Score: <span className="text-violet-lav">{problemScore.score}</span> / {problemScore.marks}</span>}
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          <label htmlFor="lang" className="sr-only">Language</label>
          <select id="lang" value={lang} onChange={(e) => setLang(e.target.value as Language)} className="h-9 rounded-lg border border-ink-line bg-ink-surface px-3 font-mono text-sm">
            {languages.map((l) => <option key={l} value={l}>{LANGUAGE_INFO[l].label}</option>)}
          </select>
          <Button size="sm" variant="ghost" onClick={resetToStarter} title="Reset to starter code"><RotateCcw className="h-4 w-4" /><span className="sr-only sm:not-sr-only">Reset</span></Button>
          <Button size="sm" variant="secondary" onClick={doRun} loading={busy === "run"} disabled={!current.trim() || Boolean(run && isPending(run.status))}><Play className="h-4 w-4" />Run</Button>
          {problemId && <Button size="sm" onClick={doSubmit} loading={busy === "submit"} disabled={submitBlocked || !current.trim() || Boolean(sub && isPending(sub.status))} title={submitTitle}><Send className="h-4 w-4" />Submit</Button>}
        </div>
      </div>
      {testId && attemptQ.data && !attempt && <Notice tone="warn">You haven't started this test yet. <Link className="underline" to={`/student/tests/${testId}`}>Start it from the test page</Link> to submit; your timer begins then.</Notice>}
      {testId && attempt && timeUp && <Notice tone="warn">Your time for this test is over. You can still run code, but submissions are closed.</Notice>}
      {limitReached && <Notice tone="warn">You've used all {attempt!.maxSubmissionsPerProblem} submissions for this problem.</Notice>}
      {starter?.functionSignature && <p className="font-mono text-xs text-violet-lav">{starter.functionSignature}</p>}
      {starter?.instructions && <p className="text-xs text-text-muted">{starter.instructions}</p>}

      <LazyCodeEditor language={lang} height="52vh" value={current} onChange={setCurrent} ariaLabel={`${LANGUAGE_INFO[lang].label} code editor`} />

      <section className="rounded-2xl border border-ink-line bg-ink-surface/60">
        <div className="px-2"><Tabs label="Execution panels" tabs={tabs} value={panel} onChange={setPanel} /></div>
        <div className="min-w-0 p-4">
          {execError && <Notice tone="error" className="mb-3">{execError}</Notice>}
          {panel === "input" && (
            <div className="space-y-2">
              <label htmlFor="stdin" className="text-sm font-medium">Input for Run (stdin)</label>
              {p && p.examples.length > 0 && (
                <div className="flex flex-wrap gap-1">{p.examples.map((ex) => <button key={ex.number} type="button" onClick={() => setStdin(ex.input)} className="rounded-md border border-ink-line px-2 py-1 font-mono text-xs text-text-muted hover:text-text">Example {ex.number}</button>)}</div>
              )}
              <textarea id="stdin" value={stdin} onChange={(e) => setStdin(e.target.value)} rows={6} spellCheck={false} className="w-full rounded-lg border border-ink-line bg-ink/70 p-3 font-mono text-xs" placeholder="Type the input your program reads…" />
              <p className="text-xs text-text-muted">Run never counts as a submission and never uses hidden test cases.</p>
            </div>
          )}
          {panel === "output" && <RunView run={run} onCancel={cancelRun} cancelling={busy === "cancel"} />}
          {panel === "result" && <SubmissionView sub={sub} />}
          {panel === "history" && (
            history.length === 0 ? <p className="text-sm text-text-muted">No submissions yet.</p> : (
              <ul className="divide-y divide-ink-line">
                {history.map((h) => (
                  <li key={h.id}><button type="button" onClick={() => openSubmission(h.id)} className="flex w-full flex-wrap items-center gap-3 py-2 text-left text-sm hover:text-violet-lav">
                    <span className="font-mono text-xs text-text-muted">#{h.attemptNumber}</span>
                    <StatusBadge status={h.status} />
                    <span className="font-mono text-xs">{LANGUAGE_INFO[h.language].label}</span>
                    <span className="font-mono text-xs">{h.passedCount}/{h.totalCount}</span>
                    {h.score !== null && <span className="font-mono text-xs text-violet-lav">{h.score}/{h.totalMarks}</span>}
                    <span className="ml-auto text-xs text-text-muted">{new Date(h.submittedAt).toLocaleString()}</span>
                  </button></li>
                ))}
              </ul>
            )
          )}
        </div>
      </section>
    </div>
  );
}

function RunView({ run, onCancel, cancelling }: { run: StudentRun | null; onCancel: () => void; cancelling: boolean }) {
  if (!run) return <p className="text-sm text-text-muted">Press <strong>Run</strong> to execute your code with the custom input.</p>;
  return (
    <div className="space-y-3" data-testid="run-output">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={run.status} run />
        {!isPending(run.status) && <Metrics timeMs={run.executionTimeMs} memoryKb={run.memoryKb} />}
        {run.status === "QUEUED" && <Button size="sm" variant="ghost" onClick={onCancel} loading={cancelling}><Square className="h-3.5 w-3.5" />Cancel</Button>}
      </div>
      {isPending(run.status) ? <p className="text-sm text-text-muted">{run.status === "QUEUED" ? "Waiting for a free judge…" : "Running…"}</p> : (
        <div className="grid min-w-0 gap-3 md:grid-cols-2">
          {run.compileOutput ? <div className="md:col-span-2"><OutputBlock label="Compiler output" text={run.compileOutput} tone="bad" /></div> : <>
            <OutputBlock label="Output (stdout)" text={run.stdout} />
            <OutputBlock label="Errors (stderr)" text={run.stderr} tone={run.stderr ? "bad" : undefined} />
          </>}
        </div>
      )}
    </div>
  );
}

function SubmissionView({ sub }: { sub: SubmissionDetail | SubmissionSummary | null }) {
  if (!sub) return <p className="text-sm text-text-muted">Press <strong>Submit</strong> to grade your code against all test cases (public and hidden).</p>;
  const detail = "results" in sub ? sub : null;
  return (
    <div className="space-y-3" data-testid="submission-result">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={sub.status} />
        {!isPending(sub.status) && <>
          <span className="font-mono text-sm">{sub.passedCount}/{sub.totalCount} tests passed</span>
          {sub.score !== null && <span className="font-mono text-sm text-violet-lav">Score {sub.score} / {sub.totalMarks}</span>}
          {sub.penaltyPercent > 0 && <span className="font-mono text-xs text-warn">−{sub.penaltyPercent}% penalty</span>}
          <Metrics timeMs={sub.executionTimeMs} memoryKb={sub.memoryKb} />
        </>}
      </div>
      {isPending(sub.status) && <p className="text-sm text-text-muted">{sub.status === "QUEUED" ? "Queued for judging…" : "Judging…"}</p>}
      {detail?.errorMessage && (sub.status === "COMPILATION_ERROR" ? <OutputBlock label="Compiler output" text={detail.errorMessage} tone="bad" /> : <Notice tone={sub.status === "INTERNAL_ERROR" ? "warn" : "error"}>{detail.errorMessage}</Notice>)}
      {detail && detail.results.length > 0 && sub.status !== "COMPILATION_ERROR" && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead><tr className="text-left font-mono text-[11px] uppercase tracking-wider text-text-muted"><th className="py-2 pr-3">Case</th><th className="pr-3">Result</th><th className="pr-3">Time</th><th>Memory</th></tr></thead>
            <tbody className="divide-y divide-ink-line">
              {detail.results.map((r) => (
                <tr key={r.ordinal} className="align-top">
                  <td className="py-2 pr-3 font-mono text-xs">{r.hidden ? `Hidden #${r.ordinal}` : `Example #${r.ordinal}`}</td>
                  <td className="py-2 pr-3"><VerdictLabel v={r.status} />
                    {!r.hidden && r.status === "WRONG_ANSWER" && (
                      <details className="mt-1 text-xs"><summary className="cursor-pointer text-text-muted">Compare</summary>
                        <div className={cn("mt-2 grid gap-2 md:grid-cols-3")}><OutputBlock label="Input" text={r.input} /><OutputBlock label="Expected" text={r.expectedOutput} /><OutputBlock label="Your output" text={r.actualOutput} /></div>
                      </details>
                    )}
                  </td>
                  <td className="py-2 pr-3 font-mono text-xs">{r.executionTimeMs ?? "—"}{r.executionTimeMs !== null ? " ms" : ""}</td>
                  <td className="py-2 font-mono text-xs">{r.memoryKb !== null ? `${r.memoryKb} KB` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-text-muted">Hidden test cases show only whether they passed.</p>
        </div>
      )}
    </div>
  );
}
