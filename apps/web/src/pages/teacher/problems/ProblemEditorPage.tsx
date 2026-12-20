import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Archive, CheckCircle2, CircleDashed, Code2, Copy, Eye, FileCode2, FileText, FlaskConical, Gauge, Info, ListChecks, Rocket, RotateCcw, Save, Settings2, Trash2, XCircle } from "lucide-react";
import { DIFFICULTIES, LANGUAGE_INFO, LANGUAGES, problemCreateSchema, problemUpdateSchema, type Language, type OutputComparisonMode } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import { api, fieldErrors } from "@/lib/api";
import { validate } from "@/lib/forms";
import type { ProblemDetail, ProblemReadiness } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { ConfirmDialog } from "@/components/ui/confirm";
import { ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, Segmented } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { MarkdownEditor } from "@/components/markdown/MarkdownEditor";
import { ProblemStatementView } from "@/components/problems/ProblemStatementView";
import { DifficultyBadge, StatusBadge } from "@/components/problems/bits";
import { TestCaseManager } from "./TestCaseManager";
import { ReferencePanel, StarterCodePanel } from "./CodePanels";
import { cn } from "@/lib/cn";

type TabKey = "details" | "statement" | "io" | "scoring" | "tests" | "starter" | "reference" | "preview" | "publish";
type Form = {
  title: string; slug: string; difficulty: string; category: string; tags: string; statement: string; explanation: string; inputFormat: string; outputFormat: string; constraints: string;
  marks: number; scoringMode: "PARTIAL" | "ALL_OR_NOTHING"; timeLimitMs: number; memoryLimitMb: number; maxOutputKb: number; stopOnFirstFailure: boolean;
  outputComparison: OutputComparisonMode; enabledLanguages: Language[]; teacherNotes: string; isShared: boolean; practiceEnabled: boolean;
};
const toForm = (p: ProblemDetail): Form => ({
  title: p.title, slug: p.slug, difficulty: p.difficulty, category: p.category ?? "", tags: p.tags.join(", "), statement: p.statement, explanation: p.explanation ?? "",
  inputFormat: p.inputFormat, outputFormat: p.outputFormat, constraints: p.constraints, marks: p.marks, scoringMode: p.scoringMode, timeLimitMs: p.timeLimitMs,
  memoryLimitMb: p.memoryLimitMb, maxOutputKb: p.maxOutputKb, stopOnFirstFailure: p.stopOnFirstFailure, outputComparison: p.outputComparison ?? "TRAILING_WHITESPACE", enabledLanguages: p.enabledLanguages,
  teacherNotes: p.teacherNotes ?? "", isShared: p.isShared, practiceEnabled: p.practiceEnabled,
});
/** Form → API body (only changed fields). */
function diff(f: Form, p: ProblemDetail) {
  const now: Record<string, unknown> = {
    title: f.title, slug: f.slug, difficulty: f.difficulty, category: f.category.trim() || null, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean),
    statement: f.statement, explanation: f.explanation.trim() || null, inputFormat: f.inputFormat, outputFormat: f.outputFormat, constraints: f.constraints,
    marks: f.marks, scoringMode: f.scoringMode, timeLimitMs: f.timeLimitMs, memoryLimitMb: f.memoryLimitMb, maxOutputKb: f.maxOutputKb, stopOnFirstFailure: f.stopOnFirstFailure, outputComparison: f.outputComparison,
    enabledLanguages: f.enabledLanguages, teacherNotes: f.teacherNotes.trim() || null, isShared: f.isShared, practiceEnabled: f.practiceEnabled,
  };
  const before: Record<string, unknown> = { ...p, category: p.category, explanation: p.explanation, teacherNotes: p.teacherNotes };
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])));
}

/** Step 1: just enough to create a draft. The rest happens in the workspace tabs. */
export function ProblemCreatePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ title: "", difficulty: "EASY", category: "", tags: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const body = { title: f.title, difficulty: f.difficulty, category: f.category.trim() || null, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean) };
    const v = validate(problemCreateSchema, body);
    if (!v.ok) return setErrors(v.errors);
    setBusy(true);
    try {
      const r = await api<{ problem: { id: string } }>("/teacher/problems", { method: "POST", json: body });
      toast("Draft created. Now write the statement.");
      navigate(`/teacher/problems/${r.problem.id}?tab=statement`, { replace: true });
    } catch (err) { setErrors(fieldErrors(err)); toast((err as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link to="/teacher/problems" className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-violet-lav"><ArrowLeft className="h-4 w-4" />My problems</Link>
      <header><p className="label">New problem · step 1 of 2</p><h1 className="mt-1 text-3xl font-semibold">Name your problem</h1>
        <p className="mt-1 text-sm text-text-muted">This creates a private draft. Statement, test cases, starter code and the reference solution come next in the workspace.</p></header>
      <form onSubmit={submit} noValidate className="space-y-5 rounded-2xl border border-ink-line bg-ink-surface/60 p-6">
        <Field label="Title" error={errors.title}>{(id) => <Input id={id} autoFocus value={f.title} invalid={!!errors.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Longest balanced substring" />}</Field>
        <fieldset><legend className="mb-2 text-sm font-medium">Difficulty</legend>
          <Segmented label="Difficulty" value={f.difficulty} onChange={(d) => setF({ ...f, difficulty: d })} options={DIFFICULTIES.map((d) => ({ value: d, label: d.toLowerCase() }))} /></fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category (optional)" error={errors.category}>{(id) => <Input id={id} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="e.g. Strings" />}</Field>
          <Field label="Tags (comma separated)" error={errors.tags ?? errors["tags.0"]}>{(id) => <Input id={id} value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="arrays, two pointers" />}</Field>
        </div>
        <div className="flex justify-end"><Button type="submit" loading={busy}>Create draft and continue</Button></div>
      </form>
    </div>
  );
}

const CHECK_ICON = { pass: CheckCircle2, fail: XCircle, pending: CircleDashed };
const CHECK_CLS = { pass: "text-ok", fail: "text-bad", pending: "text-warn" };

export function ProblemEditorPage() {
  const { id } = useParams<{ id: string }>();
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, loading, reload } = useApi<{ problem: ProblemDetail; readiness: ProblemReadiness }>(`/teacher/problems/${id}`);
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [ack, setAck] = useState(false);
  const [confirm, setConfirm] = useState<"archive" | "delete" | "revert" | null>(null);
  const tab = (search.get("tab") as TabKey) || "details";
  const setTab = (t: TabKey) => setSearch({ tab: t }, { replace: true });

  const p = data?.problem, r = data?.readiness;
  const changes = useMemo(() => (form && p ? diff(form, p) : {}), [form, p]);
  const dirty = Object.keys(changes).length > 0;
  useEffect(() => {
    if (data && !dirty) setForm(toForm(data.problem));
  }, [data, dirty]);
  const locked = p ? p.status !== "DRAFT" : true;

  if (loading && !data) return <div className="mx-auto max-w-6xl space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-12 w-full" /><Skeleton className="h-96 w-full rounded-2xl" /></div>;
  if (error || !p || !r || !form) {
    return <div className="mx-auto max-w-xl"><ErrorState message={error ?? "Problem not found"} onRetry={reload} /></div>;
  }
  if ("readOnly" in p) { navigate("/teacher/bank", { replace: true }); return null; }

  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  async function save() {
    const v = validate(problemUpdateSchema, changes);
    if (!v.ok) { setErrors(v.errors); toast("Fix the highlighted fields.", "error"); return; }
    setSaving(true); setErrors({});
    try { await api(`/teacher/problems/${p!.id}`, { method: "PATCH", json: changes }); toast("Saved."); reload(); }
    catch (e) { setErrors(fieldErrors(e)); toast((e as Error).message, "error"); } finally { setSaving(false); }
  }
  async function lifecycle(action: "publish" | "archive" | "revert-to-draft" | "duplicate" | "delete") {
    try {
      if (action === "delete") { await api(`/teacher/problems/${p!.id}`, { method: "DELETE" }); toast("Problem deleted."); navigate("/teacher/problems"); return; }
      const res = await api<{ problem: { id: string }; pendingValidation?: boolean }>(`/teacher/problems/${p!.id}/${action}`, { method: "POST", ...(action === "publish" ? { json: { acknowledgePendingValidation: ack } } : {}) });
      if (action === "duplicate") { toast("Duplicated as a new draft."); navigate(`/teacher/problems/${res.problem.id}`); return; }
      toast(action === "publish" ? (res.pendingValidation ? "Published with reference validation pending." : "Published.") : action === "archive" ? "Archived." : "Moved back to draft.");
      reload();
    } catch (e) { toast((e as Error).message, "error"); }
  }

  const fail = (k: string) => r.checks.find((c) => c.key === k)?.state === "fail";
  const pub = p.testCases.filter((c) => !c.isHidden).length;
  const TABS = [
    { key: "details" as const, label: "Details", icon: Settings2 },
    { key: "statement" as const, label: "Statement", icon: FileText, tone: fail("statement") ? ("bad" as const) : undefined, badge: fail("statement") ? "!" : undefined },
    { key: "io" as const, label: "I/O & constraints", icon: ListChecks, tone: fail("io") || fail("constraints") ? ("bad" as const) : undefined, badge: fail("io") || fail("constraints") ? "!" : undefined },
    { key: "scoring" as const, label: "Scoring & limits", icon: Gauge },
    { key: "tests" as const, label: "Test cases", icon: FlaskConical, badge: p.testCases.length, tone: fail("publicCases") || fail("hiddenCases") ? ("warn" as const) : ("ok" as const) },
    { key: "starter" as const, label: "Starter code", icon: Code2, tone: fail("starter") ? ("warn" as const) : undefined, badge: fail("starter") ? "!" : undefined },
    { key: "reference" as const, label: "Reference", icon: FileCode2, tone: fail("reference") ? ("warn" as const) : undefined, badge: fail("reference") ? "!" : undefined },
    { key: "preview" as const, label: "Student preview", icon: Eye },
    { key: "publish" as const, label: "Publish", icon: Rocket, badge: `${r.checks.filter((c) => c.state === "pass").length}/${r.checks.length}` },
  ];
  const lockedField = locked;
  const showSave = tab === "details" || (!locked && ["statement", "io", "scoring"].includes(tab));

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Link to="/teacher/problems" className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-violet-lav"><ArrowLeft className="h-4 w-4" />My problems</Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><StatusBadge s={p.status} /><DifficultyBadge d={p.difficulty} />{p.publishedWithPendingValidation && <span className="text-xs text-warn">reference validation pending</span>}</div>
          <h1 className="mt-2 truncate text-2xl font-semibold sm:text-3xl">{p.title}</h1>
          <p className="font-mono text-xs text-text-muted">/{p.slug}{p.usedInTests > 0 && ` · used in ${p.usedInTests} test${p.usedInTests === 1 ? "" : "s"}`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" onClick={() => lifecycle("duplicate")}><Copy className="h-4 w-4" />Duplicate</Button>
          {showSave && <Button size="sm" onClick={save} loading={saving} disabled={!dirty}><Save className="h-4 w-4" />{dirty ? "Save changes" : "Saved"}</Button>}
        </div>
      </header>

      {locked && (
        <Notice tone="warn" action={<div className="flex gap-3">{p.usedInTests === 0 || p.status === "ARCHIVED" ? <button className="text-sm text-violet-lav hover:underline" onClick={() => setConfirm("revert")}>Move back to draft</button> : null}<button className="text-sm text-violet-lav hover:underline" onClick={() => lifecycle("duplicate")}>Duplicate to edit</button></div>}>
          This problem is {p.status.toLowerCase()}, so its content is locked. Sharing, practice access, tags and private notes can still change (Details tab).
        </Notice>
      )}

      <Tabs label="Problem sections" tabs={TABS} value={tab} onChange={setTab} />

      <div className="rounded-2xl border border-ink-line bg-ink-surface/40 p-5 sm:p-6">
        {tab === "details" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Field label="Title" error={errors.title}>{(fid) => <Input id={fid} disabled={locked} value={form.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
            <Field label="Slug" error={errors.slug} hint="Unique URL identifier">{(fid) => <Input id={fid} className="font-mono" disabled={locked} value={form.slug} onChange={(e) => set({ slug: e.target.value })} />}</Field>
            <fieldset disabled={locked}><legend className="mb-2 text-sm font-medium">Difficulty</legend><Segmented label="Difficulty" value={form.difficulty} onChange={(d) => !locked && set({ difficulty: d })} options={DIFFICULTIES.map((d) => ({ value: d, label: d.toLowerCase() }))} /></fieldset>
            <Field label="Category" error={errors.category}>{(fid) => <Input id={fid} value={form.category} onChange={(e) => set({ category: e.target.value })} />}</Field>
            <Field label="Tags (comma separated)" error={errors.tags ?? errors["tags.0"]}>{(fid) => <Input id={fid} value={form.tags} onChange={(e) => set({ tags: e.target.value })} />}</Field>
            <fieldset disabled={locked}><legend className="mb-2 text-sm font-medium">Enabled languages</legend>
              <div className="flex flex-wrap gap-2">{LANGUAGES.map((l) => {
                const on = form.enabledLanguages.includes(l);
                return <button key={l} type="button" role="checkbox" aria-checked={on} onClick={() => set({ enabledLanguages: on ? form.enabledLanguages.filter((x) => x !== l) : [...form.enabledLanguages, l] })}
                  className={cn("rounded-lg border px-3 py-1.5 text-sm disabled:opacity-60", on ? "border-violet bg-violet/15 text-violet-lav" : "border-ink-line text-text-muted")}>{LANGUAGE_INFO[l].label}</button>;
              })}</div>{errors.enabledLanguages && <p className="mt-1 text-xs text-bad">{errors.enabledLanguages}</p>}</fieldset>
            <label className="flex items-start gap-3 rounded-xl border border-ink-line p-4"><input type="checkbox" className="mt-1 h-4 w-4 accent-violet" checked={form.isShared} onChange={(e) => set({ isShared: e.target.checked })} />
              <span><span className="text-sm font-medium">Share in the question bank</span><span className="block text-xs text-text-muted">Other teachers can view and duplicate it once published. They can never edit your original.</span></span></label>
            <label className="flex items-start gap-3 rounded-xl border border-ink-line p-4"><input type="checkbox" className="mt-1 h-4 w-4 accent-violet" checked={form.practiceEnabled} onChange={(e) => set({ practiceEnabled: e.target.checked })} />
              <span><span className="text-sm font-medium">Open for practice</span><span className="block text-xs text-text-muted">When published, every student can read it in their problem library (no test needed).</span></span></label>
            <div className="lg:col-span-2"><Field label="Private teacher notes" hint="Marking notes for you and admins. Never shown to students." error={errors.teacherNotes}>{(fid) => <textarea id={fid} rows={3} value={form.teacherNotes} onChange={(e) => set({ teacherNotes: e.target.value })} className="w-full rounded-lg border border-ink-line bg-ink/60 px-3.5 py-2.5 text-sm focus:border-violet focus:outline-none focus:ring-2 focus:ring-violet/30" />}</Field></div>
          </div>
        )}

        {tab === "statement" && (
          <div className="space-y-5">
            <Field label="Problem statement" error={errors.statement} hint="Markdown: headings, **bold**, `code`, fenced code blocks, tables and $math$. HTML is not rendered.">{(fid) => <MarkdownEditor id={fid} value={form.statement} onChange={(v) => set({ statement: v })} readOnly={lockedField} rows={16} invalid={!!errors.statement} placeholder={"Describe the task.\n\n## Example\n\nGiven $n$ integers…"} />}</Field>
            <Field label="Explanation of the examples (optional)" error={errors.explanation}>{(fid) => <MarkdownEditor id={fid} value={form.explanation} onChange={(v) => set({ explanation: v })} readOnly={lockedField} rows={6} />}</Field>
          </div>
        )}

        {tab === "io" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Field label="Input format" error={errors.inputFormat}>{(fid) => <MarkdownEditor id={fid} value={form.inputFormat} onChange={(v) => set({ inputFormat: v })} readOnly={lockedField} rows={6} />}</Field>
            <Field label="Output format" error={errors.outputFormat}>{(fid) => <MarkdownEditor id={fid} value={form.outputFormat} onChange={(v) => set({ outputFormat: v })} readOnly={lockedField} rows={6} />}</Field>
            <div className="lg:col-span-2"><Field label="Constraints" error={errors.constraints}>{(fid) => <MarkdownEditor id={fid} value={form.constraints} onChange={(v) => set({ constraints: v })} readOnly={lockedField} rows={5} placeholder={"- $1 \\le n \\le 10^5$\n- $-10^9 \\le a_i \\le 10^9$"} />}</Field></div>
          </div>
        )}

        {tab === "scoring" && (
          <fieldset disabled={locked} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-5">
              <h2 className="font-medium">Scoring</h2>
              <Field label="Total marks" error={errors.marks}>{(fid) => <Input id={fid} type="number" min={1} max={1000} value={form.marks} onChange={(e) => set({ marks: Number(e.target.value) })} />}</Field>
              <div><p className="mb-2 text-sm font-medium">Scoring mode</p>
                <Segmented label="Scoring mode" value={form.scoringMode} onChange={(m) => !locked && set({ scoringMode: m })} options={[{ value: "PARTIAL", label: "Partial (weighted)" }, { value: "ALL_OR_NOTHING", label: "All or nothing" }]} />
                <p className="mt-2 text-xs text-text-muted">{form.scoringMode === "PARTIAL" ? "Score = marks × (weight of passed cases ÷ total weight). Set weights per test case." : "Full marks only if every test case passes; otherwise 0."}</p></div>
            </div>
            <div className="space-y-5">
              <h2 className="font-medium">Execution limits</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Time limit (ms)" error={errors.timeLimitMs}>{(fid) => <Input id={fid} type="number" min={100} max={20000} step={100} value={form.timeLimitMs} onChange={(e) => set({ timeLimitMs: Number(e.target.value) })} />}</Field>
                <Field label="Memory (MB)" error={errors.memoryLimitMb}>{(fid) => <Input id={fid} type="number" min={16} max={1024} value={form.memoryLimitMb} onChange={(e) => set({ memoryLimitMb: Number(e.target.value) })} />}</Field>
                <Field label="Max output (KB)" error={errors.maxOutputKb}>{(fid) => <Input id={fid} type="number" min={1} max={10240} value={form.maxOutputKb} onChange={(e) => set({ maxOutputKb: Number(e.target.value) })} />}</Field>
              </div>
              <div><p className="mb-2 text-sm font-medium">On a failed test case</p>
                <Segmented label="Failure behaviour" value={form.stopOnFirstFailure ? "stop" : "all"} onChange={(v) => !locked && set({ stopOnFirstFailure: v === "stop" })} options={[{ value: "all", label: "Run all tests" }, { value: "stop", label: "Stop at first failure" }]} /></div>
              <div><p className="mb-2 text-sm font-medium">Output comparison</p>
                <Segmented label="Output comparison" value={form.outputComparison} onChange={(v) => !locked && set({ outputComparison: v })} options={[{ value: "TRAILING_WHITESPACE", label: "Ignore trailing spaces" }, { value: "EXACT", label: "Exact" }, { value: "TOKENS", label: "Tokens" }]} />
                <p className="mt-2 text-xs text-text-muted">{form.outputComparison === "EXACT" ? "Output must match byte for byte (line endings normalised)." : form.outputComparison === "TOKENS" ? "Compares whitespace-separated tokens; spacing and line breaks don't matter." : "Ignores spaces at line ends and trailing blank lines; everything else must match."}</p></div>
              <p className="flex items-start gap-2 text-xs text-text-muted"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />Enforced by the Judge0 sandbox. Changing limits, comparison or languages resets reference validation to pending.</p>
            </div>
          </fieldset>
        )}

        {tab === "tests" && <TestCaseManager problemId={p.id} cases={p.testCases} locked={locked} onChange={reload} />}
        {tab === "starter" && <StarterCodePanel problemId={p.id} languages={p.enabledLanguages} starters={p.starterCodes} locked={locked} onSaved={reload} />}
        {tab === "reference" && <ReferencePanel problemId={p.id} languages={p.enabledLanguages} refs={p.referenceSolutions} locked={locked} onSaved={reload} pendingPublished={p.publishedWithPendingValidation} />}

        {tab === "preview" && (
          <div>
            <Notice tone="info" className="mb-6">This is exactly what a student sees: the statement and the {pub} public example{pub === 1 ? "" : "s"}. Hidden cases, reference solutions and your notes are never sent to students.</Notice>
            <ProblemStatementView p={{ ...p, examples: p.testCases.filter((c) => !c.isHidden) }} />
          </div>
        )}

        {tab === "publish" && (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.3fr_1fr]">
            <section aria-label="Readiness checklist">
              <h2 className="mb-4 font-medium">Publication checklist</h2>
              <ul className="space-y-2">
                {r.checks.map((c) => {
                  const Icon = CHECK_ICON[c.state];
                  return (
                    <li key={c.key} className="flex items-start gap-3 rounded-lg border border-ink-line bg-ink/40 px-3 py-2.5">
                      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", CHECK_CLS[c.state])} aria-label={c.state} />
                      <div><p className="text-sm">{c.label}</p>{c.detail && <p className="text-xs text-text-muted">{c.detail}</p>}</div>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section aria-label="Actions" className="space-y-4">
              <h2 className="font-medium">Status: {p.status.toLowerCase()}</h2>
              {p.status === "DRAFT" && (
                r.ready ? <Button className="w-full" onClick={() => lifecycle("publish")}><Rocket className="h-4 w-4" />Publish</Button>
                : r.readyExceptValidation && !r.engineAvailable ? (
                  <div className="space-y-3 rounded-xl border border-warn/30 bg-warn/5 p-4">
                    <p className="text-sm">Everything is ready except reference validation, and the execution engine is unavailable right now. Nothing has been run, so nothing has passed. You can publish now and validate later from the Reference tab.</p>
                    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-violet" checked={ack} onChange={(e) => setAck(e.target.checked)} />I understand the reference solution has not been validated, and the problem will be marked “validation pending”.</label>
                    <Button className="w-full" disabled={!ack} onClick={() => lifecycle("publish")}><Rocket className="h-4 w-4" />Publish with validation pending</Button>
                  </div>
                ) : <Notice tone="warn">Fix the failing items to publish.</Notice>
              )}
              {p.status === "PUBLISHED" && <Button variant="secondary" className="w-full" onClick={() => setConfirm("archive")}><Archive className="h-4 w-4" />Archive</Button>}
              {p.status !== "DRAFT" && <Button variant="ghost" className="w-full" onClick={() => setConfirm("revert")}><RotateCcw className="h-4 w-4" />Move back to draft</Button>}
              {p.status !== "PUBLISHED" && <Button variant="danger" className="w-full" onClick={() => setConfirm("delete")}><Trash2 className="h-4 w-4" />Delete problem</Button>}
            </section>
          </div>
        )}
      </div>

      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} danger={confirm === "delete"}
        title={confirm === "archive" ? "Archive this problem?" : confirm === "delete" ? "Delete this problem?" : "Move back to draft?"}
        confirmLabel={confirm === "archive" ? "Archive" : confirm === "delete" ? "Delete permanently" : "Move to draft"}
        onConfirm={() => lifecycle(confirm === "archive" ? "archive" : confirm === "delete" ? "delete" : "revert-to-draft")}>
        {confirm === "archive" && "It won't be available for new tests or practice. Tests that already use it keep it."}
        {confirm === "delete" && "The problem, its test cases, starter code and reference solutions will be removed. Problems used in a test can't be deleted."}
        {confirm === "revert" && "It will be hidden from students and the question bank until you publish it again. Only possible when no published test uses it."}
      </ConfirmDialog>
    </div>
  );
}
