import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { ArrowUpRight, CalendarClock, ClipboardCheck, Code2, FileCode2, Flame, History, Trophy, UserPlus } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/hooks/useApi";
import { LoadingState } from "@/components/ui/states";
import type { StudentTest } from "@/lib/types";
import { StudentTestCard } from "@/components/problems/StudentTestCard";
import { JoinByCode } from "@/components/problems/JoinByCode";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";

const WEEKS = 18;

const ACTIVITY_LABEL: Record<string, string> = {
  "auth.login": "Signed in", "auth.logout": "Signed out", "auth.register": "Created account", "auth.email_verified": "Verified email",
  "auth.password_reset": "Reset password", "account.update": "Updated profile", "account.password_change": "Changed password",
  "auth.invitation_accepted": "Accepted invitation", "auth.login_failed": "Failed sign-in attempt", "account.sessions_revoked": "Signed out other devices",
};

/** Contribution-style grid of graded submissions per day (UTC), last WEEKS weeks. */
function ActivityGrid() {
  const { data } = useApi<{ days: { date: string; count: number }[] }>(`/student/activity?weeks=${WEEKS}`);
  const counts = new Map((data?.days ?? []).map((d) => [d.date, d.count]));
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const start = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) - (WEEKS * 7 - 1) * 86_400_000;
  const shade = (n: number) => (n === 0 ? "bg-ink-raised" : n < 2 ? "bg-violet/30" : n < 4 ? "bg-violet/55" : n < 7 ? "bg-violet/80" : "bg-violet");
  return (
    <div className="overflow-x-auto">
      <div className="grid w-max grid-flow-col grid-rows-7 gap-1" role="img" aria-label={`Coding activity: ${total} submission${total === 1 ? "" : "s"} in the last ${WEEKS} weeks`}>
        {Array.from({ length: WEEKS * 7 }, (_, i) => {
          const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
          const n = counts.get(date) ?? 0;
          return <span key={i} title={`${date}: ${n}`} className={`h-3 w-3 rounded-[3px] ${shade(n)}`} />;
        })}
      </div>
    </div>
  );
}

function Section({ title, icon: Icon, children, className }: { title: string; icon: typeof Code2; children: React.ReactNode; className?: string }) {
  return (
    <section className={className} aria-label={title}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-text-muted"><Icon className="h-4 w-4 text-violet" aria-hidden />{title}</h2>
      {children}
    </section>
  );
}

export function StudentDashboard() {
  const { user } = useAuth();
  const overview = useApi<{ activity: { id: string; action: string; createdAt: string }[] }>("/student/overview");
  const tests = useApi<{ items: StudentTest[] }>("/student/tests");
  const items = tests.data?.items ?? [];
  const available = items.filter((t) => t.windowState !== "CLOSED" && !t.archived);
  const toJoin = available.filter((t) => t.assignment.status === "ASSIGNED");
  const joined = available.filter((t) => t.assignment.status === "JOINED");
  const first = user?.name.split(" ")[0] ?? "coder";
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-10">
      {/* Welcome banner with inline stats */}
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-3xl border border-ink-line bg-gradient-to-r from-violet-deep/30 via-ink-surface to-ink-surface p-6 sm:p-8">
        <div className="absolute -right-16 -top-24 h-64 w-64 rounded-full bg-violet/20 blur-3xl" aria-hidden />
        <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="label">{greet}</p>
            <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">Ready to compete, {first}?</h1>
            <p className="mt-2 max-w-lg text-text-muted">Your solved problems, tests and submissions will show up here as you work.</p>
            <Link to="/student/workspace" className={buttonVariants({ className: "mt-6" })}><Code2 className="h-4 w-4" />Open coding workspace</Link>
          </div>
          <dl className="grid grid-cols-3 gap-6 font-mono">
            {[["Solved", "0", Trophy], ["Attempted", "0", FileCode2], ["Streak", "0d", Flame]].map(([k, v, Icon]) => {
              const I = Icon as typeof Trophy;
              return (
                <div key={k as string}>
                  <dt className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-text-muted"><I className="h-3.5 w-3.5" aria-hidden />{k as string}</dt>
                  <dd className="mt-1 font-display text-3xl font-semibold">{v as string}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      </motion.section>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-10">
          <Section title="Coding activity" icon={Flame}>
            <div className="rounded-2xl border border-ink-line bg-ink-surface/60 p-5">
              <ActivityGrid />
              <p className="mt-3 text-xs text-text-muted">Each square is a day. It fills in as you submit solutions.</p>
            </div>
          </Section>

          <Section title="Recent submissions" icon={History}>
            <div className="overflow-hidden rounded-2xl border border-ink-line">
              <table className="w-full text-left text-sm">
                <thead className="bg-ink-surface font-mono text-[11px] uppercase tracking-wider text-text-muted">
                  <tr><th className="px-4 py-2.5 font-normal">Problem</th><th className="px-4 py-2.5 font-normal">Language</th><th className="px-4 py-2.5 font-normal">Verdict</th><th className="hidden px-4 py-2.5 font-normal sm:table-cell">When</th></tr>
                </thead>
              </table>
              <EmptyState icon={FileCode2} title="No submissions yet" className="m-4 border-ink-line/60">Your submitted solutions and their verdicts will be listed here.</EmptyState>
            </div>
          </Section>
        </div>

        <div className="space-y-10">
          <Section title="Assigned tests" icon={CalendarClock}>
            {tests.loading && !tests.data ? <LoadingState /> : toJoin.length === 0 ? (
              <EmptyState icon={ClipboardCheck} title="Nothing waiting">When a teacher assigns you a test, it appears here with its opening time.</EmptyState>
            ) : <div className="space-y-3">{toJoin.map((t) => <StudentTestCard key={t.id} t={t} />)}</div>}
          </Section>
          <Section title="Available tests" icon={ClipboardCheck}>
            <div className="space-y-3">
              {joined.map((t) => <StudentTestCard key={t.id} t={t} />)}
              {!tests.loading && joined.length === 0 && <p className="text-sm text-text-muted">Tests you've joined show up here.</p>}
              <JoinByCode />
            </div>
          </Section>
          <Section title="Recent activity" icon={History}>
            {overview.loading && !overview.data ? <LoadingState /> : (
              <ol className="relative space-y-4 border-l border-ink-line pl-5">
                {(overview.data?.activity ?? []).map((a) => (
                  <li key={a.id} className="relative">
                    <span className="absolute -left-[27px] top-0.5 h-3.5 w-3.5 rounded-full bg-violet/70 ring-4 ring-ink" aria-hidden />
                    <p className="flex items-center gap-2 text-sm">{ACTIVITY_LABEL[a.action] ?? a.action}<Badge tone="muted">account</Badge></p>
                    <p className="mt-0.5 font-mono text-xs text-text-muted">{new Date(a.createdAt).toLocaleString()}</p>
                  </li>
                ))}
                <li className="relative">
                  <span className="absolute -left-[27px] top-0.5 h-3.5 w-3.5 rounded-full bg-violet ring-4 ring-ink" aria-hidden />
                  <p className="flex items-center gap-2 text-sm"><UserPlus className="h-3.5 w-3.5 text-violet-lav" aria-hidden />Joined Violet Nexus</p>
                  <p className="mt-0.5 font-mono text-xs text-text-muted">{user ? new Date(user.createdAt).toLocaleString() : ""}</p>
                </li>
              </ol>
            )}
            <Link to="/student/workspace" className="mt-6 inline-flex items-center gap-1 text-sm text-violet-lav hover:underline">Warm up in the workspace <ArrowUpRight className="h-3.5 w-3.5" /></Link>
          </Section>
        </div>
      </div>
    </div>
  );
}
