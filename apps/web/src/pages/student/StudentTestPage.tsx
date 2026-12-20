import { useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CalendarClock, Clock, Lock, Timer } from "lucide-react";
import { LANGUAGE_INFO } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import { useServerCountdown } from "@/hooks/useServerClock";
import { api } from "@/lib/api";
import type { AttemptDto, StudentProblemItem, StudentTest } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { DifficultyBadge, WindowBadge, fmtDateTime } from "@/components/problems/bits";

type Data = { test: StudentTest; problems: (StudentProblemItem & { order: number })[]; serverTime: string };

export function StudentTestPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { data, error, loading, reload } = useApi<Data>(`/student/tests/${id}`);
  const [password, setPassword] = useState(""); const [joinError, setJoinError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const t = data?.test;
  const joinedNow = t?.assignment.status === "JOINED";
  const att = useApi<{ attempt: AttemptDto | null; serverTime: string }>(joinedNow ? `/student/tests/${id}/attempt` : null);
  const attempt = att.data?.attempt ?? null;
  const personal = useServerCountdown(attempt?.status === "IN_PROGRESS" ? attempt.deadlineAt : undefined, att.data?.serverTime);
  const [finishing, setFinishing] = useState(false);
  async function startAttempt() {
    setBusy(true);
    try { await api(`/student/tests/${id}/attempt`, { method: "POST" }); att.reload(); }
    catch (err) { toast((err as Error).message, "error"); } finally { setBusy(false); }
  }
  async function finishAttempt() {
    try { await api(`/student/tests/${id}/attempt/finish`, { method: "POST" }); toast("Test finished. Your submissions are final."); att.reload(); }
    catch (err) { toast((err as Error).message, "error"); } finally { setFinishing(false); }
  }
  const countdown = useServerCountdown(t?.windowState === "UPCOMING" ? t.startsAt : t?.windowState === "OPEN" ? t.endsAt : undefined, data?.serverTime);
  useEffect(() => { if (t && countdown === null && t.windowState === "UPCOMING") { const x = setTimeout(reload, 1500); return () => clearTimeout(x); } }, [countdown, t, reload]);

  async function join(e: FormEvent) {
    e.preventDefault(); setBusy(true); setJoinError(null);
    try { await api(`/student/tests/${id}/join`, { method: "POST", json: password ? { password } : {} }); toast("You've joined the test."); reload(); }
    catch (err) { setJoinError((err as Error).message); } finally { setBusy(false); }
  }

  if (loading && !data) return <div className="mx-auto max-w-4xl space-y-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-48 rounded-2xl" /></div>;
  if (error || !t) return <div className="mx-auto max-w-xl"><ErrorState message={error ?? "Test not found"} /></div>;
  const joined = t.assignment.status === "JOINED";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link to="/student" className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-violet-lav"><ArrowLeft className="h-4 w-4" />Arena</Link>
      <section className="relative overflow-hidden rounded-3xl border border-ink-line bg-gradient-to-br from-violet-deep/25 via-ink-surface to-ink-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2"><WindowBadge w={t.windowState} />{joined && <span className="text-xs text-ok">joined</span>}</div>
        <h1 className="mt-3 text-3xl font-semibold">{t.title}</h1>
        <p className="mt-1 text-sm text-text-muted">by {t.teacher.name}</p>
        {t.description && <p className="mt-4 max-w-2xl text-sm">{t.description}</p>}
        <dl className="mt-6 grid gap-4 font-mono text-xs sm:grid-cols-3">
          <div><dt className="flex items-center gap-1 text-text-muted"><CalendarClock className="h-3.5 w-3.5" />Window</dt><dd className="mt-1">{fmtDateTime(t.startsAt)} → {fmtDateTime(t.endsAt)}</dd></div>
          <div><dt className="flex items-center gap-1 text-text-muted"><Clock className="h-3.5 w-3.5" />Duration</dt><dd className="mt-1">{t.durationMinutes} minutes</dd></div>
          <div><dt className="flex items-center gap-1 text-text-muted"><Timer className="h-3.5 w-3.5" />{t.windowState === "UPCOMING" ? "Opens in" : t.windowState === "OPEN" ? "Closes in" : "Status"}</dt><dd className="mt-1 text-violet-lav">{countdown ?? (t.windowState === "CLOSED" ? "Closed" : "…")}</dd></div>
        </dl>
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-1 text-xs text-text-muted">
          <span>Languages: {t.allowedLanguages.map((l) => LANGUAGE_INFO[l].label).join(", ")}</span>
          <span>Submissions per problem: {t.maxSubmissionsPerProblem ?? "unlimited"}</span>
          <span>Counts your {t.submissionPolicy === "BEST" ? "best" : "last"} submission</span>
          {t.wrongAttemptPenalty > 0 && <span>−{t.wrongAttemptPenalty}% per wrong attempt</span>}
        </div>
      </section>

      {!joined && t.windowState === "UPCOMING" && <Notice tone="info">You can join once the test opens. The countdown uses the server's clock.</Notice>}
      {!joined && t.windowState === "OPEN" && (
        <form onSubmit={join} className="space-y-3 rounded-2xl border border-violet/40 bg-violet/5 p-5">
          <p className="font-medium">Ready? Join to see the problems.</p>
          {t.requiresPassword && <label className="block"><span className="mb-1 flex items-center gap-1.5 text-sm"><Lock className="h-3.5 w-3.5" />Test password</span><Input type="password" aria-label="Test password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
          {joinError && <p role="alert" className="text-sm text-bad">{joinError}</p>}
          <Button type="submit" loading={busy}>Join test</Button>
        </form>
      )}
      {!joined && t.windowState === "CLOSED" && <Notice tone="warn">This test has closed.</Notice>}

      {joined && (
        <section aria-label="Your attempt" className="flex flex-wrap items-center gap-4 rounded-2xl border border-ink-line bg-ink-surface/60 p-5">
          {!attempt ? (
            t.windowState === "OPEN" ? <>
              <div className="min-w-0 flex-1"><p className="font-medium">Start when you're ready</p><p className="text-sm text-text-muted">You'll have {t.durationMinutes} minutes (or until the test closes, whichever comes first). The timer keeps running if you close the page.</p></div>
              <Button onClick={startAttempt} loading={busy}><Timer className="h-4 w-4" />Start test</Button>
            </> : <p className="text-sm text-text-muted">You didn't start this test.</p>
          ) : <>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{attempt.status === "IN_PROGRESS" && personal ? <>Time left: <span className="font-mono text-violet-lav" data-testid="personal-timer">{personal}</span></> : attempt.status === "COMPLETED" ? "You finished this test" : "Your time is up"}</p>
              <p className="text-sm text-text-muted">Score so far: <span className="font-mono text-text">{attempt.totalScore}</span> / {attempt.totalMarks}</p>
            </div>
            {attempt.status === "IN_PROGRESS" && personal && <Button variant="secondary" onClick={() => setFinishing(true)}>Finish test</Button>}
          </>}
        </section>
      )}

      {joined && (
        <section aria-label="Problems" className="space-y-3">
          <h2 className="text-lg font-medium">Problems</h2>
          {data!.problems.length === 0 ? <p className="text-sm text-text-muted">Problems appear here when the test opens.</p> : (
            <ol className="space-y-2">
              {data!.problems.map((p, i) => {
                const sc = attempt?.problems.find((x) => x.problemId === p.id);
                return (
                <li key={p.id}><Link to={`/student/problems/${p.id}?testId=${t.id}`} className="flex items-center gap-4 rounded-xl border border-ink-line bg-ink-surface/60 px-4 py-3 transition-colors hover:border-violet/50">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink-raised font-mono text-sm text-violet-lav">{String.fromCharCode(65 + i)}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{p.title}</span>
                  <DifficultyBadge d={p.difficulty} /><span className="font-mono text-xs text-text-muted">{sc ? `${sc.score} / ` : ""}{p.marks} marks</span><ArrowRight className="h-4 w-4 text-text-muted" />
                </Link></li>
              ); })}
            </ol>
          )}
        </section>
      )}
      <ConfirmDialog open={finishing} onClose={() => setFinishing(false)} onConfirm={finishAttempt} title="Finish the test?" confirmLabel="Finish test">Your submissions so far are final and you won't be able to submit again.</ConfirmDialog>
    </div>
  );
}
