import { useEffect, useState } from "react";
import { CircleDashed, CheckCircle2, Play, Save, XCircle } from "lucide-react";
import { LANGUAGE_INFO, type Language } from "@vn/shared";
import type { ReferenceDto, StarterDto } from "@/lib/types";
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
  PASSED: { icon: CheckCircle2, cls: "text-ok", label: "Passed all test cases" },
  FAILED: { icon: XCircle, cls: "text-bad", label: "Failed validation" },
};

export function ReferencePanel({ problemId, languages, refs, locked, onSaved }: { problemId: string; languages: Language[]; refs: ReferenceDto[]; locked: boolean; onSaved: () => void }) {
  const toast = useToast();
  const [lang, setLang] = useState<Language>(refs[0]?.language ?? languages[0] ?? "PYTHON");
  const existing = refs.find((r) => r.language === lang);
  const [code, setCode] = useState(existing?.sourceCode ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { setCode(refs.find((r) => r.language === lang)?.sourceCode ?? ""); }, [lang, refs]);

  async function save() {
    setBusy("save");
    try {
      if (existing) await api(`/teacher/reference-solutions/${existing.id}`, { method: "PATCH", json: { sourceCode: code } });
      else await api(`/teacher/problems/${problemId}/reference-solutions`, { method: "POST", json: { language: lang, sourceCode: code } });
      toast(`${LANGUAGE_INFO[lang].label} reference solution saved.`); onSaved();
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

  return (
    <div className="space-y-4">
      <Notice tone="info">Reference solutions are visible only to you and administrators. Before publishing, the platform must run them against every test case. That needs the execution engine, which arrives in Module 4; until then validation stays <strong>pending</strong> and is never reported as passed.</Notice>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LangTabs langs={languages} value={lang} onChange={setLang} mark={(l) => (refs.some((r) => r.language === l) ? "ok" : undefined)} />
        {st && <span className={cn("flex items-center gap-1.5 text-sm", st.cls)}><st.icon className="h-4 w-4" aria-hidden />{st.label}</span>}
      </div>
      {existing?.validationMessage && <p className="text-xs text-text-muted">{existing.validationMessage}</p>}
      <LazyCodeEditor language={lang} value={code} onChange={setCode} readOnly={locked} height="340px" ariaLabel={`${LANGUAGE_INFO[lang].label} reference solution`} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={validateRefs} loading={busy === "validate"} disabled={!refs.length}><Play className="h-4 w-4" />Run validation</Button>
        {!locked && <Button onClick={save} loading={busy === "save"} disabled={!code.trim() || code === existing?.sourceCode}><Save className="h-4 w-4" />{existing ? "Save changes" : "Save reference solution"}</Button>}
      </div>
    </div>
  );
}
