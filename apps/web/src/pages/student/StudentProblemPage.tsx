import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Code2 } from "lucide-react";
import { LANGUAGE_INFO } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import type { StudentProblem } from "@/lib/types";
import { buttonVariants } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { ProblemStatementView } from "@/components/problems/ProblemStatementView";
import { cn } from "@/lib/cn";

export function StudentProblemPage() {
  const { id } = useParams<{ id: string }>();
  const [search] = useSearchParams();
  const testId = search.get("testId");
  const { data, error, loading } = useApi<{ problem: StudentProblem }>(`/student/problems/${id}${testId ? `?testId=${encodeURIComponent(testId)}` : ""}`);
  const p = data?.problem;
  const [lang, setLang] = useState<string | null>(null);
  const starter = p?.starterCode.find((s) => s.language === (lang ?? p.starterCode[0]?.language));

  if (loading && !data) return <div className="mx-auto max-w-5xl space-y-4"><Skeleton className="h-10 w-80" /><Skeleton className="h-96 rounded-2xl" /></div>;
  if (error || !p) return <div className="mx-auto max-w-xl"><ErrorState message={error ?? "Problem not found"} /></div>;
  const back = testId ? `/student/tests/${testId}` : "/student/problems";

  return (
    <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1.5fr_1fr]">
      <div className="min-w-0 space-y-4">
        <Link to={back} className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-violet-lav"><ArrowLeft className="h-4 w-4" />{testId ? "Back to test" : "Problems"}</Link>
        <ProblemStatementView p={p} />
      </div>
      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start" aria-label="Starter code">
        <div className="rounded-2xl border border-ink-line bg-ink-surface/60 p-4">
          <p className="label mb-3">Starter code</p>
          <div className="flex flex-wrap gap-1">{p.starterCode.map((s) => (
            <button key={s.language} onClick={() => setLang(s.language)} className={cn("rounded-md px-2.5 py-1 text-xs", starter?.language === s.language ? "bg-violet text-white" : "text-text-muted hover:bg-ink-raised")}>{LANGUAGE_INFO[s.language].label}</button>
          ))}</div>
          {starter ? <>
            {starter.functionSignature && <p className="mt-3 rounded-md bg-ink px-2 py-1 font-mono text-xs text-violet-lav">{starter.functionSignature}</p>}
            {starter.instructions && <p className="mt-2 text-xs text-text-muted">{starter.instructions}</p>}
            <pre className="mt-3 max-h-72 overflow-auto rounded-lg border border-ink-line bg-ink p-3 font-mono text-[12px] leading-5">{starter.sourceCode}</pre>
          </> : <p className="mt-3 text-sm text-text-muted">No starter code.</p>}
          <Link to={`/student/workspace?problem=${p.id}${testId ? `&testId=${testId}` : ""}${starter ? `&lang=${starter.language}` : ""}`} className={buttonVariants({ className: "mt-4 w-full" })}><Code2 className="h-4 w-4" />Open in workspace</Link>
          <p className="mt-2 text-center text-[11px] text-text-muted">Run with your own input, then submit to be graded on all test cases.</p>
        </div>
      </aside>
    </div>
  );
}
