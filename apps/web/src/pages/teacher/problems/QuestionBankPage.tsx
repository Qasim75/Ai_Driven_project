import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Copy, Library, Search } from "lucide-react";
import { DIFFICULTIES, LANGUAGE_INFO } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import type { BankProblemDetail, ProblemListItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { Markdown } from "@/components/markdown/Markdown";
import { CaseBlock, DifficultyBadge, TagList } from "@/components/problems/bits";

type Paged = { items: ProblemListItem[]; total: number; page: number; pageSize: number };

/** Card grid (unlike the table in "My problems"): browsing, not managing. */
export function QuestionBankPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState(""); const [debounced, setDebounced] = useState("");
  const [difficulty, setDifficulty] = useState(""); const [tag, setTag] = useState(""); const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => { setDebounced(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const params = new URLSearchParams({ scope: "bank", page: String(page), pageSize: "12", ...(debounced && { q: debounced }), ...(difficulty && { difficulty }), ...(tag && { tag }) });
  const list = useApi<Paged>(`/teacher/problems?${params}`);
  const tags = useApi<{ tags: string[] }>("/teacher/problems/tags");
  const detail = useApi<{ problem: BankProblemDetail | (BankProblemDetail & { readOnly?: false }) }>(viewing ? `/teacher/problems/${viewing}` : null);
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;

  async function duplicate(id: string, title: string) {
    try {
      const r = await api<{ problem: { id: string } }>(`/teacher/problems/${id}/duplicate`, { method: "POST" });
      toast(`"${title}" copied to your problems as a draft.`);
      navigate(`/teacher/problems/${r.problem.id}`);
    } catch (e) { toast((e as Error).message, "error"); }
  }

  const d = detail.data?.problem;
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Link to="/teacher/problems" className="inline-flex items-center gap-1 text-sm text-text-muted hover:text-violet-lav"><ArrowLeft className="h-4 w-4" />My problems</Link>
      <header><p className="label">Problem studio</p><h1 className="mt-1 text-3xl font-semibold">Question bank</h1>
        <p className="mt-1 max-w-2xl text-sm text-text-muted">Published problems shared by every teacher. Add them to your tests as they are, or duplicate one into your own workspace to change it. The original stays with its author.</p></header>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" aria-hidden />
          <Input aria-label="Search question bank" placeholder="Search by title" className="h-10 pl-9" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select aria-label="Difficulty" className="h-10 rounded-lg border border-ink-line bg-ink-surface px-3 text-sm" value={difficulty} onChange={(e) => { setDifficulty(e.target.value); setPage(1); }}><option value="">Any difficulty</option>{DIFFICULTIES.map((x) => <option key={x} value={x}>{x[0] + x.slice(1).toLowerCase()}</option>)}</select>
        <select aria-label="Tag" className="h-10 rounded-lg border border-ink-line bg-ink-surface px-3 text-sm" value={tag} onChange={(e) => { setTag(e.target.value); setPage(1); }}><option value="">Any tag</option>{tags.data?.tags.map((t) => <option key={t} value={t}>{t}</option>)}</select>
      </div>

      {list.loading && !list.data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>
      ) : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : !list.data?.items.length ? (
        <EmptyState icon={Library} title="Nothing in the bank yet">When teachers publish shared problems, they show up here.</EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.data.items.map((p) => (
            <li key={p.id} className="group flex flex-col rounded-2xl border border-ink-line bg-ink-surface/60 p-5 transition-colors hover:border-violet/50">
              <div className="flex items-start justify-between gap-3"><DifficultyBadge d={p.difficulty} /><span className="font-mono text-xs text-text-muted">{p.marks} marks</span></div>
              <h2 className="mt-3 font-display text-lg font-medium leading-snug">{p.title}</h2>
              <p className="mt-1 text-xs text-text-muted">by {p.isOwner ? "you" : p.author.name} · {p.publicCases + p.hiddenCases} test cases</p>
              <TagList tags={p.tags} className="mt-3" />
              <div className="mt-auto flex gap-2 pt-5">
                <Button size="sm" variant="secondary" onClick={() => setViewing(p.id)}>View</Button>
                <Button size="sm" variant="ghost" onClick={() => duplicate(p.id, p.title)}><Copy className="h-3.5 w-3.5" />Duplicate</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && <div className="flex justify-end gap-2 font-mono text-xs"><Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</Button><span className="self-center text-text-muted">{page} / {pages}</span><Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button></div>}

      <Dialog open={!!viewing} onClose={() => setViewing(null)} title={d?.title ?? "Problem"} description={d ? `by ${d.isOwner ? "you" : d.author.name}` : undefined} className="max-w-3xl">
        {detail.loading || !d ? (detail.error ? <ErrorState message={detail.error} /> : <LoadingState />) : (
          <div className="max-h-[70vh] space-y-5 overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center gap-2"><DifficultyBadge d={d.difficulty} /><TagList tags={d.tags} /><span className="font-mono text-xs text-text-muted">{d.timeLimitMs} ms · {d.memoryLimitMb} MB · {d.enabledLanguages.map((l) => LANGUAGE_INFO[l].label).join(", ")}</span></div>
            <Markdown source={d.statement} />
            <div className="grid gap-4 sm:grid-cols-2"><div><p className="label mb-1">Input</p><Markdown source={d.inputFormat} /></div><div><p className="label mb-1">Output</p><Markdown source={d.outputFormat} /></div></div>
            <div><p className="label mb-1">Constraints</p><Markdown source={d.constraints} /></div>
            {"publicExamples" in d && d.publicExamples?.map((ex, i) => (
              <div key={i} className="grid gap-3 sm:grid-cols-2"><CaseBlock label={`Example ${i + 1} input`} value={ex.input} /><CaseBlock label="Expected output" value={ex.expectedOutput} /></div>
            ))}
            <p className="text-xs text-text-muted">{d.hiddenCases} hidden test cases stay private to the author and are copied when you duplicate.</p>
            <div className="flex justify-end"><Button onClick={() => duplicate(d.id, d.title)}><Copy className="h-4 w-4" />Duplicate to my problems</Button></div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
