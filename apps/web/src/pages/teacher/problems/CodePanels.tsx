import { useEffect, useState } from "react";
import { CircleDashed, CheckCircle2, History, Loader2, Play, Save, XCircle } from "lucide-react";
import { LANGUAGE_INFO, type Language } from "@vn/shared";
import type { ReferenceDto, StarterDto, ValidationHistoryItem } from "@/lib/types";
import { usePolling } from "@/hooks/usePolling";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { LazyCodeEditor } from "@/components/code/LazyCodeEditor";
import { cn } from "@/lib/cn";

/** Sensible empty stubs teachers can start from. */
export const STUBS: Record<Language, string> = {
  PYTHON: "import sys\n\ndef solve() -> None:\n    data = sys.stdin.read().split()\n    # TODO: write your solution\n\nif __name__ == \"__main__\":\n    solve()\n",
  C: "#include <stdio.h>\n\nint main(void) {\n    /* TODO: read input and print the answer */\n    return 0;\n}\n",
  CPP: "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // TODO: read input and print the answer\n    return 0;\n}\n",
  JAVA: "import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner in = new Scanner(System.in);\n        // TODO: read input and print the answer\n    }\n}\n",
  JAVASCRIPT: "const input = require(\"fs\").readFileSync(0, \"utf8\").trim().split(/\\s+/);\n// TODO: compute and print the answer\n",
};

function LangTabs({ langs, value, onChange, mark }: { langs: Language[]; value: Language; onChange: (l: Language) => void; mark?: (l: Language) => "ok" | "missing" | undefined }) {
  return (
    <div className="flex flex-wrap gap-1" role="tablist" aria-label="Language">
      {langs.map((l) => (
        <button key={l} role="tab" aria-selected={value === l} onClick={() => onChange(l)}
          className={cn("flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm", value === l ? "border-violet bg-violet/15 text-violet-lav" : "border-ink-line text-text-muted hover:text-text")}>
          {LANGUAGE_INFO[l].label}
          {mark?.(l) === "ok" && <CheckCircle2 className="h-3.5 w-3.5 text-ok" aria-label="has code" />}
          {mark?.(l) === "missing" && <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-label="missing" />}
        </button>
      ))}
    </div>
  );
}

type StarterForm = Record<string, { sourceCode: string; functionSignature: string; instructions: string }>;

export function StarterCodePanel({ problemId, languages, starters, locked, onSaved }: { problemId: string; languages: Language[]; starters: StarterDto[]; locked: boolean; onSaved: () => void }) {
  const toast = useToast();
  const toForm = (): StarterForm => Object.fromEntries(languages.map((l) => {
    const s = starters.find((x) => x.language === l);
    return [l, { sourceCode: s?.sourceCode ?? "", functionSignature: s?.functionSignature ?? "", instructions: s?.instructions ?? "" }];
  }));
  const [form, setForm] = useState<StarterForm>(toForm);
  const [lang, setLang] = useState<Language>(languages[0] ?? "PYTHON");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setForm(toForm()); if (!languages.includes(lang)) setLang(languages[0] ?? "PYTHON"); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [starters, languages.join()]);
  const cur = form[lang] ?? { sourceCode: "", functionSignature: "", instructions: "" };
  const set = (patch: Partial<typeof cur>) => setForm({ ...form, [lang]: { ...cur, ...patch } });

  async function save() {
    setBusy(true);
    try {
      const entries = languages.filter((l) => form[l]?.sourceCode.trim()).map((l) => ({ language: l, sourceCode: form[l]!.sourceCode, functionSignature: form[l]!.functionSignature.trim() || null, instructions: form[l]!.instructions.trim() || null }));
      await api(`/teacher/problems/${problemId}/starter-code`, { method: "PUT", json: { entries } });
      toast(`Starter code saved for ${entries.length} language${entries.length === 1 ? "" : "s"}.`);
      onSaved();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-muted">Students start from this code in the workspace. Every enabled language needs starter code before publishing.</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LangTabs langs={languages} value={lang} onChange={setLang} mark={(l) => (form[l]?.sourceCode.trim() ? "ok" : "missing")} />
        {!locked && !cur.sourceCode.trim() && <Button size="sm" variant="ghost" onClick={() => set({ sourceCode: STUBS[lang] })}>Insert {LANGUAGE_INFO[lang].label} template</Button>}
      </div>
      <LazyCodeEditor language={lang} value={cur.sourceCode} onChange={(v) => set({ sourceCode: v })} readOnly={locked} height="320px" ariaLabel={`${LANGUAGE_INFO[lang].label} starter code`} />
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Function signature (optional)" hint="Shown above the editor, e.g. def solve(nums: list[int]) -> int">{(id) => <Input id={id} className="font-mono" disabled={locked} value={cur.functionSignature} onChange={(e) => set({ functionSignature: e.target.value })} />}</Field>
        <Field label="Language-specific instructions (optional)">{(id) => <Input id={id} disabled={locked} value={cur.instructions} placeholder="e.g. Use long long for large sums" onChange={(e) => set({ instructions: e.target.value })} />}</Field>
      </div>
      {!locked && <div className="flex justify-end"><Button onClick={save} loading={busy}><Save className="h-4 w-4" />Save starter code</Button></div>}
    </div>
  );
}

const VALIDATION = {
  PENDING: { icon: CircleDashed, cls: "text-warn", label: "Validation pending" },
  RUNNING: { icon: Loader2, cls: "text-violet-lav", label: "Validating…" },
  PASSED: { icon: CheckCircle2, cls: "text-ok", label: "Passed all test cases" },
  FAILED: { icon: XCircle, cls: "text-bad", label: "Failed validation" },
};

export function ReferencePanel({ problemId, languages, refs, locked, onSaved, pendingPublished }: { problemId: string; languages: Language[]; refs: ReferenceDto[]; locked: boolean; onSaved: () => void; pendingPublished?: boolean }) {
  const toast = useToast();
  const [lang, setLang] = useState<Language>(refs[0]?.language ?? languages[0] ?? "PYTHON");
  const existing = refs.find((r) => r.language === lang);
  const [code, setCode] = useState(existing?.sourceCode ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [history, setHistory] = useState<ValidationHistoryItem[] | null>(null);
  useEffect(() => { setCode(refs.find((r) => r.language === lang)?.sourceCode ?? ""); }, [lang, refs]);
  const running = refs.some((r) => r.validationStatus === "RUNNING");
  // While the worker validates, refresh the problem so the status updates without a manual reload.
  usePolling(running, () => onSaved(), 1500);
  const loadHistory = () => api<{ items: ValidationHistoryItem[] }>(`/teacher/problems/${problemId}/reference-solutions/validations`).then((r) => setHistory(r.items)).catch(() => setHistory([]));
  useEffect(() => { if (history !== null && !running) void loadHistory(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [running]);

  async function save() {
    setBusy("save");
    try {
      if (existing) await api(`/teacher/reference-solutions/${existing.id}`, { method: "PATCH", json: { sourceCode: code } });
      else await api(`/teacher/problems/${problemId}/reference-solutions`, { method: "POST", json: { language: lang, sourceCode: code } });
      toast(`${LANGUAGE_INFO[lang].label} reference solution saved. Validation was reset to pending.`); onSaved();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(null); }
  }
  async function validateRefs() {
    setBusy("validate");
    try {
      const r = await api<{ engineAvailable: boolean; message: string }>(`/teacher/problems/${problemId}/reference-solutions/validate`, { method: "POST" });
      toast(r.message, r.engineAvailable ? "success" : "info"); onSaved();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(null); }
  }
  const st = existing ? VALIDATION[existing.validationStatus] : null;
  const details = existing?.validationDetails ?? null;

  return (
    <div className="space-y-4">
      <Notice tone="info">Reference solutions are visible only to you and administrators, and are never sent to students or to any AI service. Before publishing, the execution engine runs each one against every test case; it is marked <strong>passed</strong> only if all cases pass. If the engine is unavailable, validation stays <strong>pending</strong>.</Notice>
      {pendingPublished && <Notice tone="warn">This problem was published while validation was pending. Run validation now; the warning clears once every reference solution passes.</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LangTabs langs={languages} value={lang} onChange={setLang} mark={(l) => (refs.some((r) => r.language === l) ? "ok" : undefined)} />
        {st && <span className={cn("flex items-center gap-1.5 text-sm", st.cls)} data-testid="validation-status"><st.icon className={cn("h-4 w-4", existing?.validationStatus === "RUNNING" && "animate-spin")} aria-hidden />{st.label}</span>}
      </div>
      {existing?.validationMessage && <p className="text-xs text-text-muted">{existing.validationMessage}{existing.validatedAt && ` · ${new Date(existing.validatedAt).toLocaleString()}`}</p>}
      {details && details.length > 0 && (
        <div className="flex flex-wrap gap-1" aria-label="Latest validation by test case">
          {details.map((d) => (
            <span key={d.order} title={`Case ${d.order}${d.isHidden ? " (hidden)" : ""}: ${d.verdict}${d.timeMs !== null ? `, ${d.timeMs} ms` : ""}`}
              className={cn("rounded px-1.5 py-0.5 font-mono text-[10px]", d.verdict === "PASSED" ? "bg-ok/15 text-ok" : d.verdict === "SKIPPED" ? "bg-ink-raised text-text-muted" : "bg-bad/15 text-bad")}>
              {d.isHidden ? "H" : "P"}{d.order}
            </span>
          ))}
        </div>
      )}
      <LazyCodeEditor language={lang} value={code} onChange={setCode} readOnly={locked} height="340px" ariaLabel={`${LANGUAGE_INFO[lang].label} reference solution`} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={() => void loadHistory()}><History className="h-4 w-4" />Validation history</Button>
        <Button variant="secondary" onClick={validateRefs} loading={busy === "validate"} disabled={!refs.length || running}><Play className="h-4 w-4" />{refs.some((r) => r.validationStatus !== "PENDING") ? "Re-run validation" : "Run validation"}</Button>
        {!locked && <Button onClick={save} loading={busy === "save"} disabled={!code.trim() || code === existing?.sourceCode}><Save className="h-4 w-4" />{existing ? "Save changes" : "Save reference solution"}</Button>}
      </div>
      {history && (
        <div className="rounded-xl border border-ink-line">
          <p className="border-b border-ink-line px-3 py-2 text-sm font-medium">Validation history</p>
          {history.length === 0 ? <p className="px-3 py-3 text-sm text-text-muted">No validation runs yet.</p> : (
            <ul className="divide-y divide-ink-line text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                  <span className={cn("font-mono text-xs", h.status === "PASSED" ? "text-ok" : h.status === "FAILED" ? "text-bad" : "text-warn")}>{h.status}</span>
                  <span className="font-mono text-xs">{LANGUAGE_INFO[h.language].label}</span>
                  <span className="font-mono text-xs">{h.passedCount}/{h.totalCount}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-text-muted">{h.message}</span>
                  <span className="text-xs text-text-muted">{h.triggeredBy ?? "system"} · {new Date(h.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
