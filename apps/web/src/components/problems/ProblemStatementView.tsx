import { Clock, Cpu, Trophy } from "lucide-react";
import type { Difficulty } from "@vn/shared";
import { Markdown } from "@/components/markdown/Markdown";
import { CaseBlock, DifficultyBadge, TagList } from "./bits";

export interface StatementData {
  title: string; difficulty: Difficulty; tags: string[]; category: string | null; marks: number; timeLimitMs: number; memoryLimitMb: number;
  statement: string; inputFormat: string; outputFormat: string; constraints: string; explanation: string | null;
  examples: { input: string; expectedOutput: string; description: string | null }[];
}

/** The problem as a student reads it. Used by the student page and the teacher's "Student preview" tab. */
export function ProblemStatementView({ p }: { p: StatementData }) {
  return (
    <article className="space-y-8">
      <header>
        <div className="flex flex-wrap items-center gap-2"><DifficultyBadge d={p.difficulty} />{p.category && <span className="label">{p.category}</span>}</div>
        <h1 className="mt-3 text-3xl font-semibold">{p.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-xs text-text-muted">
          <span className="flex items-center gap-1.5"><Trophy className="h-3.5 w-3.5 text-violet" aria-hidden />{p.marks} marks</span>
          <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-violet" aria-hidden />{p.timeLimitMs} ms</span>
          <span className="flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5 text-violet" aria-hidden />{p.memoryLimitMb} MB</span>
          <TagList tags={p.tags} />
        </div>
      </header>
      <section aria-label="Statement"><Markdown source={p.statement || "_No statement yet._"} /></section>
      <div className="grid gap-6 md:grid-cols-2">
        <section aria-label="Input format"><h2 className="label mb-2">Input</h2><Markdown source={p.inputFormat || "—"} /></section>
        <section aria-label="Output format"><h2 className="label mb-2">Output</h2><Markdown source={p.outputFormat || "—"} /></section>
      </div>
      <section aria-label="Constraints" className="rounded-xl border border-ink-line bg-ink-surface/50 p-4"><h2 className="label mb-2">Constraints</h2><Markdown source={p.constraints || "—"} /></section>
      <section aria-label="Examples" className="space-y-4">
        <h2 className="text-lg font-medium">Examples</h2>
        {p.examples.length === 0 && <p className="text-sm text-text-muted">No public examples.</p>}
        {p.examples.map((ex, i) => (
          <div key={i} className="rounded-xl border border-ink-line bg-ink-surface/40 p-4">
            <p className="mb-3 text-sm font-medium">Example {i + 1}{ex.description && <span className="font-normal text-text-muted"> · {ex.description}</span>}</p>
            <div className="grid gap-3 md:grid-cols-2"><CaseBlock label="Input" value={ex.input} /><CaseBlock label="Output" value={ex.expectedOutput} /></div>
          </div>
        ))}
      </section>
      {p.explanation && <section aria-label="Explanation"><h2 className="label mb-2">Explanation</h2><Markdown source={p.explanation} /></section>}
    </article>
  );
}
