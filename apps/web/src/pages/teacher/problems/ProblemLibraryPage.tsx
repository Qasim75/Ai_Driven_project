import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Archive, BookOpen, Copy, Eye, FilePlus2, Pencil, Search, Trash2 } from "lucide-react";
import { DIFFICULTIES, PROBLEM_STATUSES } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import type { ProblemListItem } from "@/lib/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { TableSkeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { DifficultyBadge, StatusBadge, TagList, fmtDate } from "@/components/problems/bits";
import { cn } from "@/lib/cn";

type Paged = { items: ProblemListItem[]; total: number; page: number; pageSize: number };

function IconBtn({ label, icon: Icon, onClick, danger }: { label: string; icon: typeof Eye; onClick: () => void; danger?: boolean }) {
  return <button onClick={onClick} aria-label={label} title={label} className={cn("rounded-md p-1.5 text-text-muted transition-colors", danger ? "hover:bg-bad/15 hover:text-bad" : "hover:bg-ink-raised hover:text-text")}><Icon className="h-4 w-4" /></button>;
}

export function ProblemLibraryPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState(""); const [debounced, setDebounced] = useState("");
  const [difficulty, setDifficulty] = useState(""); const [status, setStatus] = useState(""); const [tag, setTag] = useState(""); const [pendingOnly, setPendingOnly] = useState(false);
  const [sort, setSort] = useState("updatedAt"); const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<{ kind: "archive" | "delete"; p: ProblemListItem } | null>(null);
  useEffect(() => { const t = setTimeout(() => { setDebounced(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const params = new URLSearchParams({ scope: "mine", sort, order: sort === "title" ? "asc" : "desc", page: String(page), pageSize: "12", ...(debounced && { q: debounced }), ...(difficulty && { difficulty }), ...(status && { status }), ...(tag && { tag }), ...(pendingOnly && { pendingValidation: "true" }) });
  const list = useApi<Paged>(`/teacher/problems?${params}`);
  const tags = useApi<{ tags: string[] }>("/teacher/problems/tags");
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;

  async function duplicate(p: ProblemListItem) {
    try {
      const r = await api<{ problem: { id: string } }>(`/teacher/problems/${p.id}/duplicate`, { method: "POST" });
      toast(`Duplicated "${p.title}" as a new draft.`);
      navigate(`/teacher/problems/${r.problem.id}`);
    } catch (e) { toast((e as Error).message, "error"); }
  }
  async function runConfirm() {
    if (!confirm) return;
    try {
      if (confirm.kind === "archive") await api(`/teacher/problems/${confirm.p.id}/archive`, { method: "POST" });
      else await api(`/teacher/problems/${confirm.p.id}`, { method: "DELETE" });
      toast(confirm.kind === "archive" ? `"${confirm.p.title}" archived.` : `"${confirm.p.title}" deleted.`);
      list.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  }

  const select = "h-10 rounded-lg border border-ink-line bg-ink-surface px-3 text-sm";
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="label">Problem studio</p><h1 className="mt-1 text-3xl font-semibold">My problems</h1></div>
        <div className="flex gap-2">
          <Link to="/teacher/bank" className={buttonVariants({ variant: "secondary" })}><BookOpen className="h-4 w-4" />Question bank</Link>
          <Link to="/teacher/problems/new" className={buttonVariants()}><FilePlus2 className="h-4 w-4" />Create problem</Link>
        </div>
      </header>

      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" aria-hidden />
          <Input aria-label="Search problems" placeholder="Search by title" className="h-10 pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Difficulty" className={select} value={difficulty} onChange={(e) => { setDifficulty(e.target.value); setPage(1); }}><option value="">Any difficulty</option>{DIFFICULTIES.map((d) => <option key={d} value={d}>{d[0] + d.slice(1).toLowerCase()}</option>)}</select>
          <select aria-label="Status" className={select} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Any status</option>{PROBLEM_STATUSES.map((s) => <option key={s} value={s}>{s[0] + s.slice(1).toLowerCase()}</option>)}</select>
          <label className="flex items-center gap-2 text-xs text-text-muted"><input type="checkbox" className="h-4 w-4 accent-violet" checked={pendingOnly} onChange={(e) => { setPendingOnly(e.target.checked); setPage(1); }} />Published, validation pending</label>
          <select aria-label="Tag" className={select} value={tag} onChange={(e) => { setTag(e.target.value); setPage(1); }}><option value="">Any tag</option>{tags.data?.tags.map((t) => <option key={t} value={t}>{t}</option>)}</select>
          <select aria-label="Sort" className={select} value={sort} onChange={(e) => setSort(e.target.value)}><option value="updatedAt">Recently updated</option><option value="createdAt">Newest</option><option value="title">Title A–Z</option></select>
        </div>
      </div>

      {list.loading && !list.data ? <TableSkeleton cols={6} /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : !list.data?.items.length ? (
        <EmptyState icon={BookOpen} title={debounced || difficulty || status || tag || pendingOnly ? "No problems match" : "No problems yet"}
          action={<Link to="/teacher/problems/new" className={buttonVariants({ size: "sm" })}>Create your first problem</Link>}>
          Problems you write appear here. You can also duplicate one from the question bank.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-ink-line">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-ink-surface font-mono text-[11px] uppercase tracking-wider text-text-muted">
              <tr><th className="px-4 py-2.5 font-normal">Problem</th><th className="px-4 py-2.5 font-normal">Difficulty</th><th className="px-4 py-2.5 font-normal">Marks</th><th className="px-4 py-2.5 font-normal">Cases</th><th className="px-4 py-2.5 font-normal">Status</th><th className="px-4 py-2.5 font-normal">Created</th><th className="px-4 py-2.5 font-normal">Updated</th><th className="px-4 py-2.5 text-right font-normal">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-ink-line">
              {list.data.items.map((p) => (
                <tr key={p.id} className="transition-colors hover:bg-ink-surface/50">
                  <td className="px-4 py-3"><Link to={`/teacher/problems/${p.id}`} className="font-medium hover:text-violet-lav">{p.title}</Link><TagList tags={p.tags} className="mt-1" /></td>
                  <td className="px-4 py-3"><DifficultyBadge d={p.difficulty} /></td>
                  <td className="px-4 py-3 font-mono">{p.marks}</td>
                  <td className="px-4 py-3 font-mono text-xs text-text-muted">{p.publicCases} pub · {p.hiddenCases} hid</td>
                  <td className="px-4 py-3"><StatusBadge s={p.status} />{p.publishedWithPendingValidation && <p className="mt-1 text-[11px] text-warn">validation pending</p>}</td>
                  <td className="px-4 py-3 font-mono text-xs text-text-muted">{fmtDate(p.createdAt)}</td>
                  <td className="px-4 py-3 font-mono text-xs text-text-muted">{fmtDate(p.updatedAt)}</td>
                  <td className="px-4 py-3"><div className="flex justify-end gap-0.5">
                    <IconBtn label={`View ${p.title}`} icon={Eye} onClick={() => navigate(`/teacher/problems/${p.id}?tab=preview`)} />
                    <IconBtn label={`Edit ${p.title}`} icon={Pencil} onClick={() => navigate(`/teacher/problems/${p.id}`)} />
                    <IconBtn label={`Duplicate ${p.title}`} icon={Copy} onClick={() => duplicate(p)} />
                    {p.status !== "ARCHIVED" && <IconBtn label={`Archive ${p.title}`} icon={Archive} onClick={() => setConfirm({ kind: "archive", p })} />}
                    {p.status !== "PUBLISHED" && <IconBtn label={`Delete ${p.title}`} icon={Trash2} danger onClick={() => setConfirm({ kind: "delete", p })} />}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {list.data && list.data.total > 0 && (
        <div className="flex items-center justify-between font-mono text-xs text-text-muted">
          <span>{list.data.total} problem{list.data.total === 1 ? "" : "s"}</span>
          {pages > 1 && <div className="flex items-center gap-2"><Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</Button><span>{page} / {pages}</span><Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button></div>}
        </div>
      )}

      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} onConfirm={runConfirm} danger={confirm?.kind === "delete"}
        title={confirm?.kind === "archive" ? "Archive problem?" : "Delete problem?"} confirmLabel={confirm?.kind === "archive" ? "Archive" : "Delete permanently"}>
        {confirm?.kind === "archive"
          ? <>“{confirm.p.title}” won't be available for new tests or practice. Existing tests and their records keep it. You can restore it to draft later if no test depends on it.</>
          : <>“{confirm?.p.title}” and its test cases, starter code and reference solutions will be removed. Problems used in any test can't be deleted; archive them instead.</>}
      </ConfirmDialog>
    </div>
  );
}
