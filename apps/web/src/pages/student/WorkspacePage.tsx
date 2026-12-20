import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Play } from "lucide-react";
import { LANGUAGE_INFO, LANGUAGES, type Language } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import type { StudentProblem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LazyCodeEditor } from "@/components/code/LazyCodeEditor";
import { STUBS } from "@/pages/teacher/problems/CodePanels";

/**
 * Coding workspace. With ?problem=<id> it loads that problem's starter code (Module 3 integration point);
 * Module 4 wires Run/Submit to the execution engine. Monaco is bundled locally (no CDN).
 */
export default function WorkspacePage() {
  const [search] = useSearchParams();
  const problemId = search.get("problem");
  const testId = search.get("testId");
  const { data } = useApi<{ problem: StudentProblem }>(problemId ? `/student/problems/${problemId}${testId ? `?testId=${encodeURIComponent(testId)}` : ""}` : null);
  const p = data?.problem;
  const languages: Language[] = p ? p.languages : [...LANGUAGES];
  const [lang, setLang] = useState<Language>((search.get("lang") as Language) || "PYTHON");
  const [code, setCode] = useState<Partial<Record<Language, string>>>({});
  useEffect(() => {
    if (!p) return;
    setCode(Object.fromEntries(p.starterCode.map((s) => [s.language, s.sourceCode])));
    if (!p.languages.includes(lang)) setLang(p.languages[0] ?? "PYTHON");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);
  const starter = p?.starterCode.find((s) => s.language === lang);

  return (
    <div className="space-y-4">
      {p && <Link to={`/student/problems/${p.id}${testId ? `?testId=${testId}` : ""}`} className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-violet-lav"><ArrowLeft className="h-4 w-4" />{p.title}</Link>}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{p ? p.title : "Workspace"}</h1>
        <Badge tone="warn">{p ? "Execution arrives in Module 4" : "Scratchpad · execution not available yet"}</Badge>
        <div className="ml-auto flex items-center gap-2">
          <label htmlFor="lang" className="sr-only">Language</label>
          <select id="lang" value={lang} onChange={(e) => setLang(e.target.value as Language)} className="h-9 rounded-lg border border-ink-line bg-ink-surface px-3 font-mono text-sm">
            {languages.map((l) => <option key={l} value={l}>{LANGUAGE_INFO[l].label}</option>)}
          </select>
          <Button size="sm" disabled title="Code execution arrives in Module 4"><Play className="h-4 w-4" />Run</Button>
        </div>
      </div>
      {starter?.functionSignature && <p className="font-mono text-xs text-violet-lav">{starter.functionSignature}</p>}
      <LazyCodeEditor language={lang} height="60vh" value={code[lang] ?? (p ? "" : STUBS[lang])} onChange={(v) => setCode((c) => ({ ...c, [lang]: v }))} />
      <p className="text-xs text-text-muted">Code here stays in this browser tab and is not saved or run yet.</p>
    </div>
  );
}
