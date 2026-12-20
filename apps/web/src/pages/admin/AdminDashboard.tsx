import { Link } from "react-router-dom";
import { ArrowRight, Bot, Cpu, Database, Server, Settings2, Users, Workflow, Zap } from "lucide-react";
import type { HealthReport } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import { ErrorState, LoadingState, StatusDot } from "@/components/ui/states";
import type { AdminOverview } from "./types";
import { cn } from "@/lib/cn";

function Node({ icon: Icon, name, state, detail }: { icon: typeof Server; name: string; state: "up" | "down" | "pending"; detail: string }) {
  return (
    <div className={cn("flex items-center gap-3 rounded-lg border bg-ink px-3 py-2.5", state === "down" ? "border-bad/40" : state === "pending" ? "border-dashed border-ink-line" : "border-ink-line")}>
      <Icon className={cn("h-4 w-4", state === "pending" ? "text-text-muted" : "text-violet-lav")} aria-hidden />
      <div className="min-w-0 flex-1"><p className="font-mono text-xs">{name}</p><p className="truncate text-[11px] text-text-muted">{detail}</p></div>
      <StatusDot state={state} />
    </div>
  );
}

export function AdminDashboard() {
  const overview = useApi<AdminOverview>("/admin/overview");
  const health = useApi<HealthReport>("/health");
  const s = health.data?.services;
  const exec = useApi<{ configured: boolean; available: boolean; languages: { language: string; judge0Id: number; ok: boolean; problem?: string | null }[]; queue: Record<string, number> | null; workers: number | null }>("/admin/execution");
  const e = exec.data;
  const total = overview.data ? Object.values(overview.data.users).reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <div className="flex items-end justify-between">
          <div><p className="label">control center</p><h1 className="mt-1 text-2xl font-semibold">Platform overview</h1></div>
          <button onClick={() => { overview.reload(); health.reload(); exec.reload(); }} className="font-mono text-xs text-text-muted hover:text-violet-lav">↻ refresh</button>
        </div>

        {overview.loading && !overview.data ? <LoadingState /> : overview.error ? <ErrorState message={overview.error} onRetry={overview.reload} /> : overview.data && (
          <>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-ink-line bg-ink-line md:grid-cols-4">
              {[["Students", overview.data.users.STUDENT], ["Teachers", overview.data.users.TEACHER], ["Admins", overview.data.users.ADMIN], ["Active sessions", overview.data.activeSessions]].map(([k, v]) => (
                <div key={k} className="bg-ink-surface p-4"><p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">{k}</p><p className="mt-1 font-display text-3xl font-semibold">{v}</p></div>
              ))}
            </div>
            <div>
              <p className="mb-2 font-mono text-[11px] uppercase tracking-wider text-text-muted">User mix · {total} total</p>
              <div className="flex h-2 overflow-hidden rounded-full bg-ink-raised" role="img" aria-label="User distribution by role">
                {total > 0 && (["STUDENT", "TEACHER", "ADMIN"] as const).map((r, i) => (
                  <span key={r} style={{ width: `${(overview.data!.users[r] / total) * 100}%` }} className={["bg-violet", "bg-violet-lav", "bg-ok"][i]} />
                ))}
              </div>
              <div className="mt-2 flex gap-4 text-xs text-text-muted"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-violet" />Students</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-violet-lav" />Teachers</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-ok" />Admins</span></div>
            </div>
            <section className="rounded-xl border border-ink-line bg-ink-surface/60">
              <h2 className="border-b border-ink-line px-4 py-3 font-mono text-xs uppercase tracking-wider text-text-muted">audit log · latest</h2>
              {overview.data.recentAudit.length === 0 ? <p className="p-4 text-sm text-text-muted">No events recorded yet.</p> : (
                <ul className="divide-y divide-ink-line font-mono text-xs">
                  {overview.data.recentAudit.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
                      <span className="text-text-muted">{new Date(a.createdAt).toLocaleString()}</span>
                      <span className="text-violet-lav">{a.action}</span>
                      <span className="truncate text-text">{a.actor?.email ?? "system"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>

      <aside className="space-y-6">
        <section className="rounded-xl border border-ink-line bg-ink-surface/60 p-4" aria-labelledby="health">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="health" className="font-mono text-xs uppercase tracking-wider text-text-muted">system health</h2>
            {health.data && <span className={cn("font-mono text-xs", health.data.status === "ok" ? "text-ok" : "text-bad")}>{health.data.status}</span>}
          </div>
          {health.loading && !health.data ? <LoadingState /> : (
            <div className="space-y-2">
              <Node icon={Server} name="api" state={health.error && !health.data ? "down" : "up"} detail={health.data ? `uptime ${Math.round(health.data.uptimeSeconds / 60)} min` : health.error ?? ""} />
              <Node icon={Database} name="postgres" state={s?.database.status ?? "down"} detail={s?.database.latencyMs !== undefined ? `${s.database.latencyMs} ms` : "unreachable"} />
              <Node icon={Zap} name="redis" state={s?.redis.status ?? "down"} detail={s?.redis.latencyMs !== undefined ? `${s.redis.latencyMs} ms` : "unreachable"} />
              <Node icon={Cpu} name="judge0" state={!e ? "pending" : !e.configured ? "pending" : e.available ? "up" : "down"}
                detail={!e ? "…" : !e.configured ? "Not configured (JUDGE0_URL)" : e.available ? `${e.languages.filter((l) => l.ok).length}/${e.languages.length} languages verified` : e.languages.find((l) => !l.ok)?.problem ?? "Unreachable"} />
              <Node icon={Workflow} name="queue worker" state={!e || e.workers === null ? "pending" : e.workers > 0 ? "up" : "down"}
                detail={!e ? "…" : e.queue ? `${e.workers ?? 0} worker${e.workers === 1 ? "" : "s"} · ${e.queue.waiting ?? 0} waiting · ${e.queue.active ?? 0} active` : "Queue unreachable"} />
            </div>
          )}
        </section>
        <nav className="space-y-2" aria-label="Admin shortcuts">
          {[
            { to: "/admin/users", icon: Users, label: "User management", sub: "Search, filter, activate or deactivate" },
            { to: "/admin/settings", icon: Settings2, label: "Platform settings", sub: "Registration and platform name" },
            { to: "/admin/settings#ai", icon: Bot, label: "AI configuration", sub: "AI Judge switch (model setup in Module 5)" },
          ].map(({ to, icon: Icon, label, sub }) => (
            <Link key={label} to={to} className="group flex items-center gap-3 rounded-xl border border-ink-line bg-ink-surface/60 p-3.5 transition-colors hover:border-violet/50">
              <Icon className="h-5 w-5 text-violet" aria-hidden />
              <div className="flex-1"><p className="text-sm font-medium">{label}</p><p className="text-xs text-text-muted">{sub}</p></div>
              <ArrowRight className="h-4 w-4 text-text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          ))}
        </nav>
      </aside>
    </div>
  );
}
