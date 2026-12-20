import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowUpRight, BarChart3, BookOpen, ClipboardList, FilePlus2, Inbox, Library, NotebookPen, Rocket } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/hooks/useApi";
import type { ProblemListItem, TestListItem } from "@/lib/types";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { DifficultyBadge, StatusBadge, WindowBadge, fmtDate, fmtDateTime } from "@/components/problems/bits";

type Stats = { stats: { mine: number; published: number; draft: number; archived: number; questionBank: number }; recent: ProblemListItem[] };

/** Teacher studio home: real counts, recent problems, upcoming tests. */
export function TeacherDashboard() {
  const { user } = useAuth();
  const stats = useApi<Stats>("/teacher/problems/stats");
  const tests = useApi<{ items: TestListItem[] }>("/teacher/tests?pageSize=5");
  const overview = useApi<{ activeStudents: number }>("/teacher/overview");
  const s = stats.data?.stats;

  return (
    <div className="mx-auto max-w-6xl space-y-10">
      <header className="flex flex-col gap-4 border-b border-ink-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="label">Teacher studio</p><h1 className="mt-2 text-3xl font-semibold">Hello, {user?.name.split(" ")[0]}. What will you set today?</h1></div>
        <div className="flex gap-2">
          <Link to="/teacher/tests/new" className={buttonVariants({ variant: "secondary" })}><ClipboardList className="h-4 w-4" />New test</Link>
          <Link to="/teacher/problems/new" className={buttonVariants()}><FilePlus2 className="h-4 w-4" />Create problem</Link>
        </div>
      </header>

      <section aria-label="Problem overview">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-ink-line bg-ink-line md:grid-cols-5">
          {([["My problems", s?.mine, BookOpen], ["Published", s?.published, Rocket], ["Drafts", s?.draft, NotebookPen], ["Archived", s?.archived, Inbox], ["In question bank", s?.questionBank, Library]] as const).map(([k, v, Icon]) => (
            <div key={k} className="bg-ink-surface p-5">
              <dt className="flex items-center gap-1.5 text-xs text-text-muted"><Icon className="h-3.5 w-3.5 text-violet" aria-hidden />{k}</dt>
              <dd className="mt-1 font-display text-3xl font-semibold">{v ?? <Skeleton className="mt-1 h-8 w-12" />}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-5">
        <section className="min-w-0 lg:col-span-3" aria-labelledby="recent">
          <div className="mb-4 flex items-center justify-between"><h2 id="recent" className="text-lg font-medium">Recently updated</h2><Link to="/teacher/problems" className="inline-flex items-center gap-1 text-sm text-violet-lav hover:underline">All problems <ArrowUpRight className="h-3.5 w-3.5" /></Link></div>
          {stats.loading && !stats.data ? <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div> : !stats.data?.recent.length ? (
            <EmptyState icon={BookOpen} title="No problems yet" action={<Link to="/teacher/problems/new" className={buttonVariants({ size: "sm" })}>Create a problem</Link>}>Start with a problem, or duplicate one from the question bank.</EmptyState>
          ) : (
            <ul className="space-y-2">
              {stats.data.recent.map((p, i) => (
                <motion.li key={p.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                  <Link to={`/teacher/problems/${p.id}`} className="flex items-center gap-4 rounded-xl border border-ink-line bg-ink-surface/60 px-4 py-3 transition-colors hover:border-violet/50">
                    <div className="min-w-0 flex-1"><p className="truncate font-medium">{p.title}</p><p className="font-mono text-xs text-text-muted">updated {fmtDate(p.updatedAt)} · {p.publicCases + p.hiddenCases} cases</p></div>
                    <DifficultyBadge d={p.difficulty} /><StatusBadge s={p.status} />
                  </Link>
                </motion.li>
              ))}
            </ul>
          )}
        </section>

        <section className="min-w-0 lg:col-span-2" aria-labelledby="tests">
          <div className="mb-4 flex items-center justify-between"><h2 id="tests" className="text-lg font-medium">Tests</h2><Link to="/teacher/tests" className="inline-flex items-center gap-1 text-sm text-violet-lav hover:underline">All tests <ArrowUpRight className="h-3.5 w-3.5" /></Link></div>
          {tests.loading && !tests.data ? <Skeleton className="h-40 rounded-xl" /> : !tests.data?.items.length ? (
            <EmptyState icon={ClipboardList} title="No tests yet" action={<Link to="/teacher/tests/new" className={buttonVariants({ size: "sm", variant: "secondary" })}>Build a test</Link>}>Group published problems into a timed test and assign students.</EmptyState>
          ) : (
            <ul className="divide-y divide-ink-line rounded-xl border border-ink-line bg-ink-surface/60">
              {tests.data.items.map((t) => (
                <li key={t.id}><Link to={`/teacher/tests/${t.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-ink-raised/40">
                  <div className="min-w-0"><p className="truncate text-sm font-medium">{t.title}</p><p className="font-mono text-[11px] text-text-muted">{fmtDateTime(t.startsAt)} · {t.assignedCount} students</p></div>
                  {t.status === "PUBLISHED" ? <WindowBadge w={t.windowState} /> : <StatusBadge s={t.status} />}
                </Link></li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section aria-labelledby="perf">
        <h2 id="perf" className="mb-4 flex items-center gap-2 text-lg font-medium"><BarChart3 className="h-5 w-5 text-violet" aria-hidden />Student performance</h2>
        <div className="grid gap-px overflow-hidden rounded-2xl border border-ink-line bg-ink-line sm:grid-cols-4">
          {([["Avg. acceptance", null], ["Submissions", null], ["Students on platform", overview.data?.activeStudents ?? null], ["Flagged by AI", null]] as const).map(([k, v]) => (
            <div key={k} className="bg-ink-surface p-5"><p className="text-xs text-text-muted">{k}</p><p className={`mt-1 font-display text-2xl font-semibold ${v === null ? "text-text-muted" : ""}`}>{v ?? "—"}</p></div>
          ))}
        </div>
        <p className="mt-2 text-xs text-text-muted">Submission metrics populate once submissions exist (Module 4).</p>
      </section>
    </div>
  );
}
