import { useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Search } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import type { StudentProblemItem } from "@/lib/types";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { DifficultyBadge, TagList } from "@/components/problems/bits";

type Item = StudentProblemItem & { sources: { kind: "practice" | "test"; testId?: string; testTitle?: string }[] };

/** Only problems this student is authorized to open: practice problems + problems from joined, opened tests. */
export function StudentProblemsPage() {
  const { data, error, loading, reload } = useApi<{ items: Item[] }>("/student/problems");
  const [q, setQ] = useState("");
  const items = (data?.items ?? []).filter((p) => p.title.toLowerCase().includes(q.toLowerCase()) || p.tags.some((t) => t.includes(q.toLowerCase())));
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="label">Library</p><h1 className="mt-1 text-3xl font-semibold">Problems</h1><p className="mt-1 text-sm text-text-muted">Practice problems and problems from tests you've joined.</p></div>
        <div className="relative w-full sm:w-72"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" aria-hidden /><Input aria-label="Filter problems" className="h-10 pl-9" placeholder="Filter by title or tag" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </header>
      {loading && !data ? <div className="grid gap-3 sm:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div> : error ? <ErrorState message={error} onRetry={reload} /> : items.length === 0 ? (
        <EmptyState icon={BookOpen} title={q ? "No problems match" : "No problems yet"}>Join a test or wait for your teacher to open practice problems.</EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((p) => (
            <li key={p.id}><Link to={`/student/problems/${p.id}${p.sources.some((s) => s.kind === "practice") ? "" : `?testId=${p.sources[0]!.testId}`}`} className="block h-full rounded-2xl border border-ink-line bg-ink-surface/60 p-4 transition-colors hover:border-violet/50">
              <div className="flex items-start justify-between gap-3"><h2 className="font-medium">{p.title}</h2><DifficultyBadge d={p.difficulty} /></div>
              <TagList tags={p.tags} className="mt-2" />
              <p className="mt-3 text-xs text-text-muted">{p.sources.map((s) => (s.kind === "practice" ? "Practice" : s.testTitle)).join(" · ")}</p>
            </Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
