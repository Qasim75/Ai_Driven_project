import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, ClipboardList, KeyRound, Lock, Plus, Users } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import type { TestListItem } from "@/lib/types";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Segmented } from "@/components/ui/tabs";
import { StatusBadge, WindowBadge, fmtDateTime } from "@/components/problems/bits";

export function TestListPage() {
  const [status, setStatus] = useState<"" | "DRAFT" | "PUBLISHED" | "ARCHIVED">("");
  const { data, error, loading, reload } = useApi<{ items: TestListItem[]; total: number }>(`/teacher/tests?pageSize=50${status ? `&status=${status}` : ""}`);
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="label">Test builder</p><h1 className="mt-1 text-3xl font-semibold">Tests</h1></div>
        <Link to="/teacher/tests/new" className={buttonVariants()}><Plus className="h-4 w-4" />New test</Link>
      </header>
      <Segmented label="Filter by status" value={status} onChange={setStatus} options={[{ value: "", label: "All" }, { value: "DRAFT", label: "Drafts" }, { value: "PUBLISHED", label: "Published" }, { value: "ARCHIVED", label: "Archived" }]} />
      {loading && !data ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <EmptyState icon={ClipboardList} title="No tests yet" action={<Link to="/teacher/tests/new" className={buttonVariants({ size: "sm" })}>Build your first test</Link>}>A test groups published problems into a timed window you assign to students.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {data.items.map((t) => (
            <li key={t.id}>
              <Link to={`/teacher/tests/${t.id}`} className="grid gap-3 rounded-2xl border border-ink-line bg-ink-surface/60 p-5 transition-colors hover:border-violet/50 md:grid-cols-[1fr_auto] md:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><StatusBadge s={t.status} />{t.status === "PUBLISHED" && <WindowBadge w={t.windowState} />}</div>
                  <h2 className="mt-2 truncate font-display text-lg font-medium">{t.title}</h2>
                  <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-text-muted">
                    <span className="flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" aria-hidden />{fmtDateTime(t.startsAt)} → {fmtDateTime(t.endsAt)}</span>
                    <span>{t.durationMinutes} min</span><span>{t.problemCount} problem{t.problemCount === 1 ? "" : "s"}</span>
                  </p>
                </div>
                <div className="flex items-center gap-4 font-mono text-xs text-text-muted">
                  <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" aria-hidden />{t.assignedCount}</span>
                  {t.allowCodeJoin && <span className="flex items-center gap-1"><KeyRound className="h-3.5 w-3.5" aria-hidden />code join</span>}
                  {t.hasPassword && <span className="flex items-center gap-1"><Lock className="h-3.5 w-3.5" aria-hidden />password</span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
