import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import type { ImportPreviewRow, ImportSummary } from "@vn/shared";
import { API_BASE, api } from "@/lib/api";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/lib/cn";

type Result = { rows: ImportPreviewRow[]; summary: ImportSummary };
const TONE = { valid: "ok", invalid: "bad", duplicate: "warn", exists: "muted" } as const;
const LABEL = { valid: "ready", invalid: "invalid", duplicate: "duplicate", exists: "already registered" };
const STEPS = ["Upload", "Review", "Done"];

const readText = (f: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result ?? ""));
  r.onerror = () => reject(new Error("Could not read the file"));
  r.readAsText(f);
});

/** Four-step import: template → upload → preview with row errors → confirm → summary. */
export function AdminImportPage() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<string | null>(null);
  const [preview, setPreview] = useState<Result | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "problems">("all");
  const step = result ? 2 : preview ? 1 : 0;

  async function onFile(f: File | undefined) {
    if (!f) return;
    setError(null); setPreview(null); setResult(null);
    if (f.size > 2_000_000) return setError("The file is larger than 2 MB.");
    if (!/\.csv$/i.test(f.name) && f.type !== "text/csv") return setError("Choose a .csv file.");
    setFile(f.name); setBusy(true);
    try { setPreview(await api<Result>("/users/import/preview", { method: "POST", json: { csv: await readText(f) } })); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  async function commit() {
    if (!preview) return;
    setBusy(true); setError(null);
    try {
      const rows = preview.rows.filter((r) => r.status === "valid").map(({ row, name, email }) => ({ row, name, email }));
      setResult(await api<Result>("/users/import/commit", { method: "POST", json: { rows } }));
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const reset = () => { setPreview(null); setResult(null); setFile(null); setError(null); };
  const shown = (result ?? preview)?.rows.filter((r) => filter === "all" || r.status !== "valid") ?? [];
  const sum = (result ?? preview)?.summary;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/admin/users" className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-violet-lav"><ArrowLeft className="h-4 w-4" />User management</Link>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="label">control center</p><h1 className="mt-1 text-2xl font-semibold">Import students from CSV</h1>
          <p className="mt-1 max-w-xl text-sm text-text-muted">Each imported student receives an invitation email to set their own password. Passwords are never part of the file.</p></div>
        <a href={`${API_BASE}/users/import/template`} className={buttonVariants({ variant: "secondary", size: "sm" })}><Download className="h-4 w-4" />Download template</a>
      </div>

      <ol className="flex gap-2" aria-label="Import progress">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className={cn("flex-1 rounded-lg border px-3 py-2 font-mono text-xs uppercase tracking-wider", i === step ? "border-violet bg-violet/10 text-violet-lav" : i < step ? "border-ok/30 text-ok" : "border-ink-line text-text-muted")}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      {error && <Notice tone="error">{error}</Notice>}

      {step === 0 && (
        <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void onFile(e.dataTransfer.files[0]); }}
          className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-ink-line bg-ink-surface/40 px-6 py-16 text-center transition-colors hover:border-violet/60">
          <FileSpreadsheet className="h-10 w-10 text-violet" aria-hidden />
          <p className="mt-4 font-medium">{busy ? "Checking file…" : "Drop a CSV here or click to choose"}</p>
          <p className="mt-1 text-sm text-text-muted">Columns: <code className="font-mono">name</code>, <code className="font-mono">email</code> · up to 1,000 rows · 2 MB</p>
          <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} aria-label="CSV file" />
        </label>
      )}

      {sum && (
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-ink-line bg-ink-line sm:grid-cols-5" aria-label="Import summary">
          {(result
            ? [["Total rows", sum.totalRows], ["Imported", sum.imported], ["Failed", sum.failed], ["Duplicates", sum.duplicates], ["Invalid", sum.invalid + sum.existing]]
            : [["Total rows", sum.totalRows], ["Ready", sum.valid], ["Invalid", sum.invalid], ["Duplicates", sum.duplicates], ["Already registered", sum.existing]]
          ).map(([k, v]) => (
            <div key={k} className="bg-ink-surface p-4"><dt className="font-mono text-[11px] uppercase tracking-wider text-text-muted">{k}</dt><dd className="mt-1 font-display text-2xl font-semibold">{v}</dd></div>
          ))}
        </dl>
      )}

      {result && <Notice tone="success">Imported {result.summary.imported} student{result.summary.imported === 1 ? "" : "s"}. Invitations are being sent now. Rows that weren't imported are listed below with the reason.</Notice>}

      {(preview || result) && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-text-muted">{file}</p>
            <div className="flex gap-1 rounded-lg border border-ink-line bg-ink-surface p-1 text-xs">
              {(["all", "problems"] as const).map((f) => <button key={f} onClick={() => setFilter(f)} className={cn("rounded-md px-3 py-1", filter === f ? "bg-violet text-white" : "text-text-muted")}>{f === "all" ? "All rows" : "Only problems"}</button>)}
            </div>
          </div>
          <div className="max-h-[420px] overflow-auto rounded-xl border border-ink-line">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="sticky top-0 bg-ink-surface font-mono text-[11px] uppercase tracking-wider text-text-muted">
                <tr><th className="px-4 py-2.5 font-normal">Row</th><th className="px-4 py-2.5 font-normal">Name</th><th className="px-4 py-2.5 font-normal">Email</th><th className="px-4 py-2.5 font-normal">Status</th><th className="px-4 py-2.5 font-normal">Problems</th></tr>
              </thead>
              <tbody className="divide-y divide-ink-line">
                {shown.map((r) => (
                  <tr key={r.row} className={r.status !== "valid" ? "bg-bad/[0.03]" : undefined}>
                    <td className="px-4 py-2 font-mono text-xs text-text-muted">{r.row}</td>
                    <td className="px-4 py-2">{r.name || <span className="text-text-muted">—</span>}</td>
                    <td className="px-4 py-2 font-mono text-xs">{r.email || <span className="text-text-muted">—</span>}</td>
                    <td className="px-4 py-2"><Badge tone={TONE[r.status]}>{result && r.status === "valid" ? "imported" : LABEL[r.status]}</Badge></td>
                    <td className="px-4 py-2 text-xs text-bad">{r.errors.join(" · ")}</td>
                  </tr>
                ))}
                {shown.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-sm text-text-muted">No problems found. Every row is ready.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={reset}>{result ? "Import another file" : "Choose a different file"}</Button>
            {!result && <Button onClick={commit} loading={busy} disabled={!preview || preview.summary.valid === 0}><Upload className="h-4 w-4" />Import {preview?.summary.valid ?? 0} valid student{preview?.summary.valid === 1 ? "" : "s"}</Button>}
            {result && <Link to="/admin/users" className={buttonVariants()}><CheckCircle2 className="h-4 w-4" />View users</Link>}
          </div>
        </>
      )}
    </div>
  );
}
