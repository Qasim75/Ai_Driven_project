import { useEffect, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Copy, Download, EyeOff, Eye, FlaskConical, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { PROBLEM_LIMITS, TEST_CASE_CATEGORIES, testCaseSchema, type TestCaseCategory } from "@vn/shared";
import type { TestCaseDto } from "@/lib/types";
import { API_BASE, api, fieldErrors } from "@/lib/api";
import { validate } from "@/lib/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { Segmented } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";

type Draft = { input: string; expectedOutput: string; description: string; isHidden: boolean; weight: number; category: TestCaseCategory };
const EMPTY: Draft = { input: "", expectedOutput: "", description: "", isHidden: true, weight: 1, category: "BASIC" };
const preview = (s: string) => (s.length > 60 ? `${s.slice(0, 60)}…` : s).replace(/\n/g, " ⏎ ");
const area = "w-full rounded-lg border border-ink-line bg-ink/60 px-3 py-2 font-mono text-[13px] leading-5 focus:border-violet focus:outline-none focus:ring-2 focus:ring-violet/30";

function CaseDialog({ problemId, editing, onClose, onSaved }: { problemId: string; editing: TestCaseDto | "new" | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (editing === "new") setD(EMPTY);
    else if (editing) setD({ input: editing.input, expectedOutput: editing.expectedOutput, description: editing.description ?? "", isHidden: editing.isHidden, weight: editing.weight, category: editing.category });
    setErrors({});
  }, [editing]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const body = { ...d, description: d.description.trim() || null };
    const v = validate(testCaseSchema, body);
    if (!v.ok) return setErrors(v.errors);
    setBusy(true);
    try {
      if (editing === "new") await api(`/teacher/problems/${problemId}/test-cases`, { method: "POST", json: body });
      else if (editing) await api(`/teacher/test-cases/${editing.id}`, { method: "PATCH", json: body });
      toast(editing === "new" ? "Test case added." : "Test case updated.");
      onSaved(); onClose();
    } catch (err) { setErrors(fieldErrors(err)); toast((err as Error).message, "error"); } finally { setBusy(false); }
  }

  return (
    <Dialog open={!!editing} onClose={onClose} title={editing === "new" ? "Add test case" : "Edit test case"} className="max-w-2xl">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Segmented label="Visibility" value={d.isHidden ? "hidden" : "public"} onChange={(v) => setD({ ...d, isHidden: v === "hidden" })}
          options={[{ value: "public", label: "Public (students see it)" }, { value: "hidden", label: "Hidden (graded only)" }]} />
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Input" error={errors.input}>{(id) => <textarea id={id} rows={7} className={area} value={d.input} onChange={(e) => setD({ ...d, input: e.target.value })} />}</Field>
          <Field label="Expected output" error={errors.expectedOutput}>{(id) => <textarea id={id} rows={7} className={area} value={d.expectedOutput} onChange={(e) => setD({ ...d, expectedOutput: e.target.value })} />}</Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_120px_150px]">
          <Field label="Description" error={errors.description}>{(id) => <Input id={id} value={d.description} placeholder={d.isHidden ? "e.g. empty array" : "Shown to students"} onChange={(e) => setD({ ...d, description: e.target.value })} />}</Field>
          <Field label="Weight" error={errors.weight}>{(id) => <Input id={id} type="number" min={1} max={100} value={d.weight} onChange={(e) => setD({ ...d, weight: Number(e.target.value) })} />}</Field>
          <Field label="Category">{(id) => <select id={id} className="h-11 w-full rounded-lg border border-ink-line bg-ink/60 px-3 text-sm" value={d.category} onChange={(e) => setD({ ...d, category: e.target.value as TestCaseCategory })}>{TEST_CASE_CATEGORIES.map((c) => <option key={c} value={c}>{c.toLowerCase()}</option>)}</select>}</Field>
        </div>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>{editing === "new" ? "Add test case" : "Save"}</Button></div>
      </form>
    </Dialog>
  );
}

type ImportResult = { summary: { total: number; valid: number; invalid: number; publicCases: number; hiddenCases: number }; rows: { row: string; errors: string[]; preview: { isHidden: boolean; inputPreview: string; outputPreview: string; weight: number; category: string } | null }[]; imported: number };

const readFile = (f: File, asBase64: boolean) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(asBase64 ? String(r.result).split(",")[1] ?? "" : String(r.result ?? ""));
  r.onerror = () => reject(new Error("Could not read the file"));
  if (asBase64) r.readAsDataURL(f); else r.readAsText(f);
});

function ImportDialog({ problemId, open, onClose, onDone }: { problemId: string; open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [file, setFile] = useState<{ name: string; format: "csv" | "json" | "zip"; content: string } | null>(null);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setFile(null); setResult(null); setError(null); setMode("append"); } }, [open]);

  async function pick(f?: File) {
    if (!f) return;
    setError(null); setResult(null);
    const ext = f.name.split(".").pop()?.toLowerCase();
    if (ext !== "csv" && ext !== "json" && ext !== "zip") return setError("Choose a .csv, .json or .zip file.");
    if (f.size > PROBLEM_LIMITS.importMaxBytes) return setError("The file is larger than 5 MB.");
    const content = await readFile(f, ext === "zip");
    setFile({ name: f.name, format: ext, content });
    await run({ name: f.name, format: ext, content }, true);
  }
  async function run(fl = file, dryRun = true) {
    if (!fl) return;
    setBusy(true); setError(null);
    try {
      const r = await api<ImportResult>(`/teacher/problems/${problemId}/test-cases/import`, { method: "POST", json: { format: fl.format, content: fl.content, mode, dryRun } });
      setResult(r);
      if (!dryRun) { toast(`Imported ${r.imported} test case${r.imported === 1 ? "" : "s"}.`); onDone(); onClose(); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Import test cases" className="max-w-3xl"
      description={<>CSV, JSON or ZIP, up to 5 MB. The import is all-or-nothing: if any row has an error, nothing is saved. Format details are in <code className="font-mono">docs/TEST_CASE_MANAGEMENT.md</code>.</>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-text-muted">Templates:</span>
          {(["csv", "json", "zip"] as const).map((f) => <a key={f} href={`${API_BASE}/teacher/test-cases/templates/${f}`} className={buttonVariants({ size: "sm", variant: "ghost" })}><Download className="h-3.5 w-3.5" />.{f}</a>)}
        </div>
        <label className="flex cursor-pointer items-center justify-center gap-3 rounded-xl border-2 border-dashed border-ink-line px-4 py-6 text-sm hover:border-violet/60">
          <Upload className="h-5 w-5 text-violet" aria-hidden />{file ? file.name : "Choose a .csv, .json or .zip file"}
          <input type="file" accept=".csv,.json,.zip" className="sr-only" aria-label="Test case file" onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-text-muted">When saving:</span>
          <Segmented label="Import mode" value={mode} onChange={setMode} options={[{ value: "append", label: "Add to existing" }, { value: "replace", label: "Replace all" }]} />
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        {result && (
          <>
            <p className="text-sm"><span className="font-medium">{result.summary.total}</span> rows · <span className="text-ok">{result.summary.valid} valid</span> ({result.summary.publicCases} public, {result.summary.hiddenCases} hidden) · <span className={result.summary.invalid ? "text-bad" : ""}>{result.summary.invalid} with errors</span></p>
            <div className="max-h-64 overflow-auto rounded-lg border border-ink-line">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-ink-surface font-mono uppercase tracking-wider text-text-muted"><tr><th className="px-3 py-2 font-normal">Source</th><th className="px-3 py-2 font-normal">Type</th><th className="px-3 py-2 font-normal">Input</th><th className="px-3 py-2 font-normal">Output</th><th className="px-3 py-2 font-normal">Problems</th></tr></thead>
                <tbody className="divide-y divide-ink-line">
                  {result.rows.map((r) => (
                    <tr key={r.row} className={r.errors.length ? "bg-bad/5" : undefined}>
                      <td className="px-3 py-1.5 font-mono">{r.row}</td>
                      <td className="px-3 py-1.5">{r.preview ? <Badge tone={r.preview.isHidden ? "violet" : "ok"}>{r.preview.isHidden ? "hidden" : "public"}</Badge> : "—"}</td>
                      <td className="max-w-[160px] truncate px-3 py-1.5 font-mono">{r.preview?.inputPreview}</td>
                      <td className="max-w-[160px] truncate px-3 py-1.5 font-mono">{r.preview?.outputPreview}</td>
                      <td className="px-3 py-1.5 text-bad">{r.errors.join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => run(file, false)} loading={busy} disabled={!result || result.summary.invalid > 0 || result.summary.valid === 0}>
            Import {result?.summary.valid ?? 0} case{result?.summary.valid === 1 ? "" : "s"}{mode === "replace" ? " (replace all)" : ""}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Public/hidden test case workspace: add, edit, duplicate, delete, toggle visibility, reorder, bulk import. */
export function TestCaseManager({ problemId, cases, locked, onChange }: { problemId: string; cases: TestCaseDto[]; locked: boolean; onChange: () => void }) {
  const toast = useToast();
  const [filter, setFilter] = useState<"all" | "public" | "hidden">("all");
  const [editing, setEditing] = useState<TestCaseDto | "new" | null>(null);
  const [deleting, setDeleting] = useState<TestCaseDto | null>(null);
  const [importing, setImporting] = useState(false);
  const pub = cases.filter((c) => !c.isHidden).length, hid = cases.length - pub;
  const shown = cases.filter((c) => filter === "all" || (filter === "hidden") === c.isHidden);

  async function act(fn: () => Promise<unknown>, msg: string) {
    try { await fn(); toast(msg); onChange(); } catch (e) { toast((e as Error).message, "error"); }
  }
  async function move(idx: number, dir: -1 | 1) {
    const ids = cases.map((c) => c.id);
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j]!, ids[idx]!];
    await act(() => api(`/teacher/problems/${problemId}/test-cases/order`, { method: "PUT", json: { ids } }), "Order updated.");
  }

  const Req = ({ n, min, label }: { n: number; min: number; label: string }) => (
    <div className={cn("rounded-xl border px-4 py-3", n >= min ? "border-ok/30 bg-ok/5" : "border-warn/30 bg-warn/5")}>
      <p className="font-display text-2xl font-semibold">{n}<span className="text-sm font-normal text-text-muted"> / {min}+</span></p>
      <p className="text-xs text-text-muted">{label}</p>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr]">
        <Req n={pub} min={PROBLEM_LIMITS.minPublicCases} label="public cases (shown to students)" />
        <Req n={hid} min={PROBLEM_LIMITS.minHiddenCases} label="hidden cases (graded only)" />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" size="sm" disabled={locked} onClick={() => setImporting(true)}><Upload className="h-4 w-4" />Bulk import</Button>
          <Button size="sm" disabled={locked} onClick={() => setEditing("new")}><Plus className="h-4 w-4" />Add test case</Button>
        </div>
      </div>
      <Segmented label="Filter test cases" value={filter} onChange={setFilter} options={[{ value: "all", label: `All ${cases.length}` }, { value: "public", label: `Public ${pub}` }, { value: "hidden", label: `Hidden ${hid}` }]} />

      {shown.length === 0 ? (
        <EmptyState icon={FlaskConical} title="No test cases yet" action={!locked && <Button size="sm" onClick={() => setEditing("new")}>Add the first one</Button>}>
          Add at least {PROBLEM_LIMITS.minPublicCases} public examples and {PROBLEM_LIMITS.minHiddenCases} hidden cases, or import them from a file.
        </EmptyState>
      ) : (
        <ol className="space-y-2">
          {shown.map((c) => {
            const idx = cases.findIndex((x) => x.id === c.id);
            return (
              <li key={c.id} className="flex flex-col gap-3 rounded-xl border border-ink-line bg-ink-surface/50 p-3 sm:flex-row sm:items-center">
                <span className="w-8 shrink-0 font-mono text-xs text-text-muted">#{idx + 1}</span>
                <div className="flex shrink-0 gap-1.5"><Badge tone={c.isHidden ? "violet" : "ok"}>{c.isHidden ? "hidden" : "public"}</Badge><Badge tone="muted">{c.category.toLowerCase()}</Badge></div>
                <div className="grid min-w-0 flex-1 gap-1 font-mono text-xs sm:grid-cols-2">
                  <span className="truncate"><span className="text-text-muted">in </span>{preview(c.input) || "(empty)"}</span>
                  <span className="truncate"><span className="text-text-muted">out </span>{preview(c.expectedOutput)}</span>
                  {c.description && <span className="truncate font-sans text-text-muted sm:col-span-2">{c.description}</span>}
                </div>
                <span className="shrink-0 font-mono text-xs text-text-muted">×{c.weight}</span>
                {!locked && (
                  <div className="flex shrink-0 gap-0.5">
                    <button onClick={() => move(idx, -1)} disabled={filter !== "all" || idx === 0} aria-label="Move up" className="rounded-md p-1.5 text-text-muted hover:bg-ink-raised hover:text-text disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                    <button onClick={() => move(idx, 1)} disabled={filter !== "all" || idx === cases.length - 1} aria-label="Move down" className="rounded-md p-1.5 text-text-muted hover:bg-ink-raised hover:text-text disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                    <button onClick={() => act(() => api(`/teacher/test-cases/${c.id}`, { method: "PATCH", json: { isHidden: !c.isHidden } }), c.isHidden ? "Marked public." : "Marked hidden.")} aria-label={c.isHidden ? "Make public" : "Make hidden"} title={c.isHidden ? "Make public" : "Make hidden"} className="rounded-md p-1.5 text-text-muted hover:bg-ink-raised hover:text-text">{c.isHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button>
                    <button onClick={() => setEditing(c)} aria-label="Edit test case" className="rounded-md p-1.5 text-text-muted hover:bg-ink-raised hover:text-text"><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => act(() => api(`/teacher/test-cases/${c.id}/duplicate`, { method: "POST" }), "Test case duplicated.")} aria-label="Duplicate test case" className="rounded-md p-1.5 text-text-muted hover:bg-ink-raised hover:text-text"><Copy className="h-4 w-4" /></button>
                    <button onClick={() => setDeleting(c)} aria-label="Delete test case" className="rounded-md p-1.5 text-text-muted hover:bg-bad/15 hover:text-bad"><Trash2 className="h-4 w-4" /></button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <CaseDialog problemId={problemId} editing={editing} onClose={() => setEditing(null)} onSaved={onChange} />
      <ImportDialog problemId={problemId} open={importing} onClose={() => setImporting(false)} onDone={onChange} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} danger title="Delete test case?" confirmLabel="Delete"
        onConfirm={() => act(() => api(`/teacher/test-cases/${deleting!.id}`, { method: "DELETE" }), "Test case deleted.")}>
        This can't be undone.
      </ConfirmDialog>
    </div>
  );
}
