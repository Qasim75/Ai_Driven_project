import { BarChart3, BookOpen, ClipboardList, FilePlus2, Inbox, NotebookPen, Rocket } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/hooks/useApi";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";

function Column({ title, tone, icon: Icon, hint }: { title: string; tone: "muted" | "ok"; icon: typeof BookOpen; hint: string }) {
  return (
    <div className="flex min-h-[220px] flex-col rounded-2xl border border-ink-line bg-ink-surface/50">
      <div className="flex items-center justify-between border-b border-ink-line px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4 text-violet" aria-hidden />{title}</h3>
        <Badge tone={tone}>0</Badge>
      </div>
      <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-text-muted">{hint}</div>
    </div>
  );
}

/** Teacher studio: authoring board first, review and performance below. */
export function TeacherDashboard() {
  const { user } = useAuth();
  const overview = useApi<{ activeStudents: number }>("/teacher/overview");
  return (
    <div className="mx-auto max-w-6xl space-y-10">
      <header className="flex flex-col gap-4 border-b border-ink-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="label">Teacher studio</p>
          <h1 className="mt-2 text-3xl font-semibold">Hello, {user?.name.split(" ")[0]}. What will you set today?</h1>
        </div>
        <Button disabled title="Problem authoring arrives in Module 3"><FilePlus2 className="h-4 w-4" />Create problem</Button>
      </header>

      <section aria-labelledby="board">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="board" className="text-lg font-medium">Problem board</h2>
          <span className="text-xs text-text-muted">Problem authoring opens in Module 3</span>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Column title="Drafts" tone="muted" icon={NotebookPen} hint="Problems you are still writing will sit here until you publish them." />
          <Column title="Published" tone="ok" icon={Rocket} hint="Published problems are visible to students and can be added to tests." />
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-5">
        <section className="lg:col-span-3" aria-labelledby="subs">
          <h2 id="subs" className="mb-4 flex items-center gap-2 text-lg font-medium"><Inbox className="h-5 w-5 text-violet" aria-hidden />Recent student submissions</h2>
          <EmptyState icon={Inbox} title="No submissions to review">Once students submit solutions to your problems, they arrive here with their test and AI verdicts.</EmptyState>
        </section>
        <section className="lg:col-span-2" aria-labelledby="tests">
          <h2 id="tests" className="mb-4 flex items-center gap-2 text-lg font-medium"><ClipboardList className="h-5 w-5 text-violet" aria-hidden />Test management</h2>
          <EmptyState icon={ClipboardList} title="No tests yet">Group published problems into timed tests and assign them to students.</EmptyState>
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
