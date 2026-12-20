import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { BarChart3, ArrowDown, ArrowLeft, ArrowUp, Archive, CheckCircle2, Copy, KeyRound, ListOrdered, Lock, Plus, RefreshCw, Rocket, Save, Search, Settings2, Trash2, UserPlus, Users, X } from "lucide-react";
import { LANGUAGE_INFO, LANGUAGES, testCreateSchema, type Language } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import { api, fieldErrors } from "@/lib/api";
import { validate } from "@/lib/forms";
import type { AssignmentRow, ProblemListItem, TestDetail } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Segmented, Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { DifficultyBadge, StatusBadge, WindowBadge, fmtDateTime } from "@/components/problems/bits";
import { cn } from "@/lib/cn";
import { TestResultsTab } from "./TestResultsTab";

/** <input type="datetime-local"> works in local time; the API stores UTC instants. */
const toLocalInput = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : "");
const inHours = (h: number) => { const d = new Date(Date.now() + h * 3600_000); d.setMinutes(0, 0, 0); return d.toISOString(); };

type Settings = {
  title: string; description: string; startsAt: string; endsAt: string; durationMinutes: number; allowedLanguages: Language[];
  maxSubmissionsPerProblem: string; scoringMode: "PARTIAL" | "ALL_OR_NOTHING"; submissionPolicy: "BEST" | "LAST"; wrongAttemptPenalty: number;
};
const settingsBody = (s: Settings) => ({
  title: s.title, description: s.description.trim() || null, startsAt: fromLocalInput(s.startsAt), endsAt: fromLocalInput(s.endsAt), durationMinutes: s.durationMinutes,
  allowedLanguages: s.allowedLanguages, maxSubmissionsPerProblem: s.maxSubmissionsPerProblem ? Number(s.maxSubmissionsPerProblem) : null,
  scoringMode: s.scoringMode, submissionPolicy: s.submissionPolicy, wrongAttemptPenalty: s.wrongAttemptPenalty,
});

function SettingsForm({ s, set, errors, disabled }: { s: Settings; set: (p: Partial<Settings>) => void; errors: Record<string, string>; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled} className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="lg:col-span-2"><Field label="Title" error={errors.title}>{(id) => <Input id={id} value={s.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Week 6 lab test" />}</Field></div>
      <div className="lg:col-span-2"><Field label="Description (optional)" error={errors.description}>{(id) => <textarea id={id} rows={3} value={s.description} onChange={(e) => set({ description: e.target.value })} className="w-full rounded-lg border border-ink-line bg-ink/60 px-3.5 py-2.5 text-sm focus:border-violet focus:outline-none" />}</Field></div>
      <Field label="Opens" error={errors.startsAt}>{(id) => <Input id={id} type="datetime-local" value={s.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />}</Field>
      <Field label="Closes" error={errors.endsAt}>{(id) => <Input id={id} type="datetime-local" value={s.endsAt} onChange={(e) => set({ endsAt: e.target.value })} />}</Field>
      <Field label="Duration (minutes)" error={errors.durationMinutes} hint="How long each student has once they start, within the window.">{(id) => <Input id={id} type="number" min={5} max={1440} value={s.durationMinutes} onChange={(e) => set({ durationMinutes: Number(e.target.value) })} />}</Field>
      <Field label="Max submissions per problem" error={errors.maxSubmissionsPerProblem} hint="Leave empty for unlimited.">{(id) => <Input id={id} type="number" min={1} max={500} value={s.maxSubmissionsPerProblem} onChange={(e) => set({ maxSubmissionsPerProblem: e.target.value })} />}</Field>
      <div className="lg:col-span-2"><p className="mb-2 text-sm font-medium">Allowed languages</p>
        <div className="flex flex-wrap gap-2">{LANGUAGES.map((l) => { const on = s.allowedLanguages.includes(l); return (
          <button key={l} type="button" role="checkbox" aria-checked={on} onClick={() => set({ allowedLanguages: on ? s.allowedLanguages.filter((x) => x !== l) : [...s.allowedLanguages, l] })}
            className={cn("rounded-lg border px-3 py-1.5 text-sm", on ? "border-violet bg-violet/15 text-violet-lav" : "border-ink-line text-text-muted")}>{LANGUAGE_INFO[l].label}</button>); })}</div>
        {errors.allowedLanguages && <p className="mt-1 text-xs text-bad">{errors.allowedLanguages}</p>}</div>
      <div><p className="mb-2 text-sm font-medium">Scoring</p><Segmented label="Scoring mode" value={s.scoringMode} onChange={(v) => set({ scoringMode: v })} options={[{ value: "PARTIAL", label: "Partial credit" }, { value: "ALL_OR_NOTHING", label: "All or nothing" }]} /></div>
      <div><p className="mb-2 text-sm font-medium">Counted submission</p><Segmented label="Submission policy" value={s.submissionPolicy} onChange={(v) => set({ submissionPolicy: v })} options={[{ value: "BEST", label: "Best" }, { value: "LAST", label: "Last" }]} /></div>
      <Field label="Wrong-attempt penalty (% of problem marks)" error={errors.wrongAttemptPenalty} hint="0 = no penalty">{(id) => <Input id={id} type="number" min={0} max={100} value={s.wrongAttemptPenalty} onChange={(e) => set({ wrongAttemptPenalty: Number(e.target.value) })} />}</Field>
    </fieldset>
  );
}

const DEFAULTS = (): Settings => ({ title: "", description: "", startsAt: toLocalInput(inHours(24)), endsAt: toLocalInput(inHours(26)), durationMinutes: 90, allowedLanguages: [...LANGUAGES], maxSubmissionsPerProblem: "", scoringMode: "PARTIAL", submissionPolicy: "BEST", wrongAttemptPenalty: 0 });

export function TestCreatePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [s, setS] = useState<Settings>(DEFAULTS);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const body = settingsBody(s);
    const v = validate(testCreateSchema, body);
    if (!v.ok) return setErrors(v.errors);
    setBusy(true);
    try {
      const r = await api<{ test: { id: string } }>("/teacher/tests", { method: "POST", json: body });
      toast("Test created. Add problems next.");
      navigate(`/teacher/tests/${r.test.id}?tab=problems`, { replace: true });
    } catch (err) { setErrors(fieldErrors(err)); toast((err as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link to="/teacher/tests" className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-violet-lav"><ArrowLeft className="h-4 w-4" />Tests</Link>
      <header><p className="label">New test · step 1 of 3</p><h1 className="mt-1 text-3xl font-semibold">Schedule and rules</h1><p className="mt-1 text-sm text-text-muted">Times use your timezone; the server's clock decides when the test opens.</p></header>
      <form onSubmit={submit} noValidate className="space-y-6 rounded-2xl border border-ink-line bg-ink-surface/60 p-6">
        <SettingsForm s={s} set={(p) => setS({ ...s, ...p })} errors={errors} />
        <div className="flex justify-end"><Button type="submit" loading={busy}>Create test and add problems</Button></div>
      </form>
    </div>
  );
}

type TabKey = "settings" | "problems" | "access" | "students" | "publish" | "results";

function ProblemPicker({ open, onClose, exclude, onPick }: { open: boolean; onClose: () => void; exclude: string[]; onPick: (p: ProblemListItem) => void }) {
  const [scope, setScope] = useState<"mine" | "bank">("mine");
  const [q, setQ] = useState("");
  const { data, loading } = useApi<{ items: ProblemListItem[] }>(open ? `/teacher/problems?scope=${scope}&pageSize=50${scope === "mine" ? "&status=PUBLISHED" : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}` : null);
  const items = (data?.items ?? []).filter((p) => !exclude.includes(p.id));
  return (
    <Dialog open={open} onClose={onClose} title="Add problems" description="Published problems only. Question-bank problems are used as-is; the author keeps ownership." className="max-w-2xl">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-3"><Segmented label="Source" value={scope} onChange={setScope} options={[{ value: "mine", label: "My problems" }, { value: "bank", label: "Question bank" }]} />
          <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" aria-hidden /><Input aria-label="Search" className="h-10 pl-9" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
        {loading ? <LoadingState /> : items.length === 0 ? <p className="py-6 text-center text-sm text-text-muted">No published problems to add.</p> : (
          <ul className="max-h-80 divide-y divide-ink-line overflow-y-auto rounded-lg border border-ink-line">
            {items.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.title}</p><p className="font-mono text-[11px] text-text-muted">{p.marks} marks · {p.isOwner ? "yours" : p.author.name}</p></div>
                <DifficultyBadge d={p.difficulty} />
                <Button size="sm" variant="secondary" onClick={() => onPick(p)}><Plus className="h-3.5 w-3.5" />Add</Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

function StudentsTab({ test, onChange }: { test: TestDetail; onChange: () => void }) {
  const toast = useToast();
  const list = useApi<{ items: AssignmentRow[] }>(`/teacher/tests/${test.id}/assignments`);
  const [q, setQ] = useState("");
  const candidates = useApi<{ items: { id: string; name: string; email: string }[] }>(`/teacher/students?pageSize=50${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const assigned = new Set(list.data?.items.map((a) => a.studentId));
  const canRemove = test.windowState === "UPCOMING";
  const closed = test.status === "ARCHIVED" || test.windowState === "CLOSED";

  async function assign() {
    setBusy(true);
    try {
      const r = await api<{ assigned: number; alreadyAssigned: string[] }>(`/teacher/tests/${test.id}/assignments`, { method: "POST", json: { studentIds: picked } });
      toast(`Assigned ${r.assigned} student${r.assigned === 1 ? "" : "s"}${r.alreadyAssigned.length ? ` (${r.alreadyAssigned.length} already assigned)` : ""}.`);
      setPicked([]); list.reload(); onChange();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }
  async function remove(a: AssignmentRow) {
    try { await api(`/teacher/tests/${test.id}/assignments/${a.studentId}`, { method: "DELETE" }); toast(`Removed ${a.name}.`); list.reload(); onChange(); }
    catch (e) { toast((e as Error).message, "error"); }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.2fr]">
      <section aria-label="Add students" className="space-y-3">
        <h2 className="font-medium">Add students</h2>
        {closed ? <Notice tone="warn">This test is closed; no new assignments.</Notice> : <>
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" aria-hidden /><Input aria-label="Search students" className="h-10 pl-9" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>{picked.length} selected</span>
            <button className="text-violet-lav hover:underline" onClick={() => setPicked((candidates.data?.items ?? []).filter((s) => !assigned.has(s.id)).map((s) => s.id))}>Select all shown</button>
          </div>
          <ul className="max-h-72 divide-y divide-ink-line overflow-y-auto rounded-lg border border-ink-line">
            {(candidates.data?.items ?? []).map((s) => {
              const already = assigned.has(s.id), on = picked.includes(s.id);
              return (
                <li key={s.id}><label className={cn("flex items-center gap-3 px-3 py-2 text-sm", already ? "opacity-50" : "cursor-pointer hover:bg-ink-raised/40")}>
                  <input type="checkbox" className="h-4 w-4 accent-violet" disabled={already} checked={on || already} onChange={() => setPicked(on ? picked.filter((x) => x !== s.id) : [...picked, s.id])} />
                  <span className="min-w-0 flex-1"><span className="block truncate">{s.name}</span><span className="block truncate font-mono text-[11px] text-text-muted">{s.email}</span></span>
                  {already && <span className="text-[11px] text-text-muted">assigned</span>}
                </label></li>
              );
            })}
            {candidates.data?.items.length === 0 && <li className="px-3 py-4 text-center text-sm text-text-muted">No active students match.</li>}
          </ul>
          <Button className="w-full" disabled={!picked.length} loading={busy} onClick={assign}><UserPlus className="h-4 w-4" />Assign {picked.length || ""} student{picked.length === 1 ? "" : "s"}</Button>
          <p className="text-xs text-text-muted">Student groups aren't part of the platform yet; select several students at once, or enable joining by access code.</p>
        </>}
      </section>
      <section aria-label="Assigned students" className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="font-medium">Assigned</h2><span className="font-mono text-xs text-text-muted">{test.assignmentCounts.assigned} assigned · {test.assignmentCounts.joined} joined</span></div>
        {list.loading && !list.data ? <LoadingState /> : !list.data?.items.length ? <EmptyState icon={Users} title="No students yet">Assigned students see this test on their dashboard.</EmptyState> : (
          <ul className="divide-y divide-ink-line rounded-lg border border-ink-line">
            {list.data.items.map((a) => (
              <li key={a.studentId} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1"><p className="truncate">{a.name}</p><p className="truncate font-mono text-[11px] text-text-muted">{a.email}</p></div>
                {a.source === "ACCESS_CODE" && <Badge tone="muted">via code</Badge>}
                <Badge tone={a.status === "JOINED" ? "ok" : "warn"}>{a.status.toLowerCase()}</Badge>
                {canRemove && a.status === "ASSIGNED" && <button onClick={() => remove(a)} aria-label={`Remove ${a.name}`} className="rounded-md p-1 text-text-muted hover:bg-bad/15 hover:text-bad"><X className="h-4 w-4" /></button>}
              </li>
            ))}
          </ul>
        )}
        {!canRemove && <p className="text-xs text-text-muted">Assignments can only be removed before the test opens.</p>}
      </section>
    </div>
  );
}

export function TestBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const [search, setSearch] = useSearchParams();
  const { data, error, loading, reload } = useApi<{ test: TestDetail; serverTime: string }>(`/teacher/tests/${id}`);
  const [s, setS] = useState<Settings | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [probs, setProbs] = useState<{ problemId: string; marks: number; title: string; difficulty: ProblemListItem["difficulty"]; status: string }[]>([]);
  const [picker, setPicker] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"archive" | null>(null);
  const [publishIssues, setPublishIssues] = useState<{ path: string; message: string }[] | null>(null);
  const tab = (search.get("tab") as TabKey) || "settings";
  const t = data?.test;

  useEffect(() => {
    if (!t) return;
    setS({ title: t.title, description: t.description ?? "", startsAt: toLocalInput(t.startsAt), endsAt: toLocalInput(t.endsAt), durationMinutes: t.durationMinutes, allowedLanguages: t.allowedLanguages,
      maxSubmissionsPerProblem: t.maxSubmissionsPerProblem?.toString() ?? "", scoringMode: t.scoringMode, submissionPolicy: t.submissionPolicy, wrongAttemptPenalty: t.wrongAttemptPenalty });
    setProbs(t.problems.map((p) => ({ problemId: p.problemId, marks: p.marks, title: p.problem.title, difficulty: p.problem.difficulty, status: p.problem.status })));
  }, [t]);
  const probsDirty = useMemo(() => !!t && JSON.stringify(probs.map((p) => [p.problemId, p.marks])) !== JSON.stringify(t.problems.map((p) => [p.problemId, p.marks])), [probs, t]);

  if (loading && !data) return <div className="mx-auto max-w-6xl space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-96 rounded-2xl" /></div>;
  if (error || !t || !s) return <div className="mx-auto max-w-xl"><ErrorState message={error ?? "Test not found"} onRetry={reload} /></div>;
  const locked = t.status === "ARCHIVED" || (t.status === "PUBLISHED" && t.windowState !== "UPCOMING");

  async function call<T>(key: string, fn: () => Promise<T>, msg: string) {
    setBusy(key);
    try { const r = await fn(); toast(msg); reload(); return r; } catch (e) { setErrors(fieldErrors(e)); toast((e as Error).message, "error"); } finally { setBusy(null); }
  }
  const saveSettings = () => call("settings", () => api(`/teacher/tests/${t.id}`, { method: "PATCH", json: settingsBody(s) }), "Settings saved.");
  const saveProblems = () => call("problems", () => api(`/teacher/tests/${t.id}/problems`, { method: "PUT", json: { problems: probs.map(({ problemId, marks }) => ({ problemId, marks })) } }), "Problems saved.");
  async function publish() {
    setBusy("publish"); setPublishIssues(null);
    try { await api(`/teacher/tests/${t!.id}/publish`, { method: "POST" }); toast("Test published. Assigned students can see it now."); reload(); }
    catch (e) { const d = (e as { details?: unknown }).details; setPublishIssues(Array.isArray(d) ? d : null); toast((e as Error).message, "error"); } finally { setBusy(null); }
  }
  const move = (i: number, d: -1 | 1) => { const n = [...probs]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j]!, n[i]!]; setProbs(n); };

  const total = probs.reduce((a, p) => a + p.marks, 0);
  const TABS = [
    { key: "settings" as const, label: "Settings", icon: Settings2 },
    { key: "problems" as const, label: "Problems", icon: ListOrdered, badge: t.problems.length },
    { key: "access" as const, label: "Access", icon: KeyRound },
    { key: "students" as const, label: "Students", icon: Users, badge: t.assignmentCounts.assigned },
    { key: "publish" as const, label: "Publish", icon: Rocket },
    ...(t.status !== "DRAFT" ? [{ key: "results" as const, label: "Results", icon: BarChart3 }] : []),
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Link to="/teacher/tests" className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-violet-lav"><ArrowLeft className="h-4 w-4" />Tests</Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><StatusBadge s={t.status} />{t.status === "PUBLISHED" && <WindowBadge w={t.windowState} />}</div>
          <h1 className="mt-2 truncate text-2xl font-semibold sm:text-3xl">{t.title}</h1>
          <p className="font-mono text-xs text-text-muted">{fmtDateTime(t.startsAt)} → {fmtDateTime(t.endsAt)} · {t.durationMinutes} min · {t.totalMarks} marks</p>
        </div>
        <Button variant="ghost" size="sm" onClick={async () => { const r = await call("dup", () => api<{ test: { id: string } }>(`/teacher/tests/${t.id}/duplicate`, { method: "POST" }), "Duplicated as a new draft."); if (r) navigate(`/teacher/tests/${r.test.id}`); }}><Copy className="h-4 w-4" />Duplicate</Button>
      </header>
      {locked && <Notice tone="warn">{t.status === "ARCHIVED" ? "This test is archived." : "This test has opened, so settings and problems are locked. You can still assign students until it closes."}</Notice>}

      <Tabs label="Test sections" tabs={TABS} value={tab} onChange={(k) => setSearch({ tab: k }, { replace: true })} />
      <div className="rounded-2xl border border-ink-line bg-ink-surface/40 p-5 sm:p-6">
        {tab === "settings" && <div className="space-y-6"><SettingsForm s={s} set={(p) => setS({ ...s, ...p })} errors={errors} disabled={locked} />{!locked && <div className="flex justify-end"><Button onClick={saveSettings} loading={busy === "settings"}><Save className="h-4 w-4" />Save settings</Button></div>}</div>}

        {tab === "problems" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-text-muted">{probs.length} problem{probs.length === 1 ? "" : "s"} · <span className="font-mono">{total}</span> total marks</p>
              {!locked && <Button size="sm" variant="secondary" onClick={() => setPicker(true)}><Plus className="h-4 w-4" />Add problems</Button>}</div>
            {probs.length === 0 ? <EmptyState icon={ListOrdered} title="No problems yet" action={!locked && <Button size="sm" onClick={() => setPicker(true)}>Add problems</Button>}>Pick published problems from your library or the question bank.</EmptyState> : (
              <ol className="space-y-2">
                {probs.map((p, i) => (
                  <li key={p.problemId} className="flex flex-wrap items-center gap-3 rounded-xl border border-ink-line bg-ink/40 px-4 py-3">
                    <span className="font-mono text-xs text-text-muted">{String.fromCharCode(65 + i)}</span>
                    <div className="min-w-0 flex-1"><p className="truncate font-medium">{p.title}</p>{p.status !== "PUBLISHED" && <p className="text-xs text-bad">{p.status.toLowerCase()}: publish or remove it before publishing the test</p>}</div>
                    <DifficultyBadge d={p.difficulty} />
                    <label className="flex items-center gap-2 text-xs text-text-muted">Marks<Input aria-label={`Marks for ${p.title}`} type="number" min={1} max={1000} disabled={locked} className="h-9 w-20" value={p.marks} onChange={(e) => setProbs(probs.map((x, j) => (j === i ? { ...x, marks: Number(e.target.value) } : x)))} /></label>
                    {!locked && <div className="flex gap-0.5">
                      <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="rounded-md p-1.5 text-text-muted hover:bg-ink-raised disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                      <button onClick={() => move(i, 1)} disabled={i === probs.length - 1} aria-label="Move down" className="rounded-md p-1.5 text-text-muted hover:bg-ink-raised disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                      <button onClick={() => setProbs(probs.filter((_, j) => j !== i))} aria-label={`Remove ${p.title}`} className="rounded-md p-1.5 text-text-muted hover:bg-bad/15 hover:text-bad"><Trash2 className="h-4 w-4" /></button>
                    </div>}
                  </li>
                ))}
              </ol>
            )}
            {!locked && <div className="flex justify-end"><Button onClick={saveProblems} loading={busy === "problems"} disabled={!probsDirty}><Save className="h-4 w-4" />Save problems</Button></div>}
            <ProblemPicker open={picker} onClose={() => setPicker(false)} exclude={probs.map((p) => p.problemId)} onPick={(p) => setProbs([...probs, { problemId: p.id, marks: p.marks, title: p.title, difficulty: p.difficulty, status: p.status }])} />
          </div>
        )}

        {tab === "access" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="space-y-3 rounded-xl border border-ink-line p-5">
              <h2 className="flex items-center gap-2 font-medium"><KeyRound className="h-4 w-4 text-violet" />Access code</h2>
              <p className="select-all font-mono text-3xl tracking-[0.3em] text-violet-lav">{t.accessCode}</p>
              <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-violet" disabled={locked} checked={t.allowCodeJoin} onChange={(e) => call("code", () => api(`/teacher/tests/${t.id}`, { method: "PATCH", json: { allowCodeJoin: e.target.checked } }), e.target.checked ? "Code joining enabled." : "Code joining disabled.")} />
                <span>Let unassigned students join with this code<span className="block text-xs text-text-muted">Assigned students never need the code.</span></span></label>
              <Button size="sm" variant="secondary" loading={busy === "regen"} disabled={t.status === "ARCHIVED" || t.windowState === "CLOSED"} onClick={() => call("regen", () => api(`/teacher/tests/${t.id}/access-code`, { method: "POST" }), "New access code generated; the old one stopped working.")}><RefreshCw className="h-4 w-4" />Generate new code</Button>
            </section>
            <section className="space-y-3 rounded-xl border border-ink-line p-5">
              <h2 className="flex items-center gap-2 font-medium"><Lock className="h-4 w-4 text-violet" />Access password</h2>
              <p className="text-sm text-text-muted">{t.hasPassword ? "A password is set. Every student must enter it to join. It's stored hashed and can't be shown again." : "No password. Optional: students must enter it to join, even if assigned."}</p>
              {!locked && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void call("pw", () => api(`/teacher/tests/${t.id}`, { method: "PATCH", json: { accessPassword: password } }), "Password set.").then(() => setPassword("")); }}>
                <Input aria-label="New access password" type="password" autoComplete="new-password" placeholder={t.hasPassword ? "New password" : "Set a password"} value={password} onChange={(e) => setPassword(e.target.value)} />
                <Button type="submit" size="sm" disabled={password.length < 4} loading={busy === "pw"}>Set</Button></form>}
              {!locked && t.hasPassword && <Button size="sm" variant="ghost" onClick={() => call("pw", () => api(`/teacher/tests/${t.id}`, { method: "PATCH", json: { accessPassword: null } }), "Password removed.")}>Remove password</Button>}
            </section>
          </div>
        )}

        {tab === "students" && <StudentsTab test={t} onChange={reload} />}
        {tab === "results" && <TestResultsTab testId={t.id} />}

        {tab === "publish" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_1fr]">
            <section className="space-y-3">
              <h2 className="font-medium">Before publishing</h2>
              <ul className="space-y-2 text-sm">
                {[["At least one problem", t.problems.length > 0], ["Every problem is published", t.problems.every((p) => p.problem.status === "PUBLISHED")], ["Closing time is in the future", new Date(t.endsAt) > new Date(data!.serverTime)], ["Allowed languages supported by every problem", t.problems.every((p) => t.allowedLanguages.every((l) => p.problem.enabledLanguages.includes(l)))]].map(([label, ok]) => (
                  <li key={label as string} className="flex items-center gap-2"><CheckCircle2 className={cn("h-4 w-4", ok ? "text-ok" : "text-text-muted/40")} />{label as string}</li>
                ))}
              </ul>
              {publishIssues && <Notice tone="error"><ul className="list-disc pl-4">{publishIssues.map((i, k) => <li key={k}>{i.message}</li>)}</ul></Notice>}
            </section>
            <section className="space-y-3">
              {t.status === "DRAFT" && <Button className="w-full" onClick={publish} loading={busy === "publish"}><Rocket className="h-4 w-4" />Publish test</Button>}
              {t.status === "PUBLISHED" && <Notice tone="success">Published. Assigned students see it on their dashboard; it opens at {fmtDateTime(t.startsAt)} (server time).</Notice>}
              {t.status !== "ARCHIVED" && <Button variant="secondary" className="w-full" onClick={() => setConfirm("archive")}><Archive className="h-4 w-4" />Archive test</Button>}
            </section>
          </div>
        )}
      </div>
      <ConfirmDialog open={confirm === "archive"} onClose={() => setConfirm(null)} title="Archive this test?" confirmLabel="Archive"
        onConfirm={() => call("archive", () => api(`/teacher/tests/${t.id}/archive`, { method: "POST" }), "Test archived.")}>
        Students who haven't joined will no longer see it. Joined students keep their records. This can't be undone.
      </ConfirmDialog>
    </div>
  );
}
