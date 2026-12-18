import { NavLink, Outlet } from "react-router-dom";
import { Activity, Settings2, Users } from "lucide-react";
import type { HealthReport } from "@vn/shared";
import { Logo } from "@/components/brand/Logo";
import { StatusDot } from "@/components/ui/states";
import { useApi } from "@/hooks/useApi";
import { UserMenu } from "./UserMenu";
import { cn } from "@/lib/cn";

const NAV = [
  { to: "/admin", label: "Control", icon: Activity, end: true },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/settings", label: "Settings", icon: Settings2 },
];

/** Admin: dense console with a live service strip across the top. */
export function AdminLayout() {
  const { data } = useApi<HealthReport>("/health");
  return (
    <div className="min-h-screen bg-[#0B0716]">
      <div className="flex items-center gap-5 overflow-x-auto border-b border-ink-line bg-ink px-4 py-1.5 font-mono text-[11px] text-text-muted">
        <span className="text-violet-lav">sys</span>
        {data ? Object.entries(data.services).map(([k, v]) => (
          <span key={k} className="flex items-center gap-1.5 whitespace-nowrap"><StatusDot state={v.status} />{k}{v.latencyMs !== undefined && <span className="opacity-60">{v.latencyMs}ms</span>}</span>
        )) : <span>probing…</span>}
        <span className="flex items-center gap-1.5 whitespace-nowrap opacity-60"><StatusDot state="pending" />judge0 · not deployed</span>
        <span className="flex items-center gap-1.5 whitespace-nowrap opacity-60"><StatusDot state="pending" />worker · not deployed</span>
      </div>
      <header className="border-b border-ink-line">
        <div className="flex h-14 items-center gap-6 px-4 sm:px-6">
          <Logo to="/admin" suffix="control" />
          <nav aria-label="Admin" className="flex gap-1">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => cn("flex items-center gap-2 rounded-md px-3 py-1.5 font-mono text-xs uppercase tracking-wider", isActive ? "bg-ink-raised text-violet-lav" : "text-text-muted hover:text-text")}>
                <Icon className="h-3.5 w-3.5" aria-hidden /><span className="hidden sm:inline">{label}</span>
              </NavLink>
            ))}
          </nav>
          <UserMenu className="ml-auto" compact />
        </div>
      </header>
      <main className="px-4 py-6 sm:px-6"><Outlet /></main>
    </div>
  );
}
