import { NavLink, Outlet } from "react-router-dom";
import { Code2, LayoutGrid } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { UserMenu } from "./UserMenu";
import { cn } from "@/lib/cn";

const NAV = [
  { to: "/student", label: "Arena", icon: LayoutGrid, end: true },
  { to: "/student/workspace", label: "Workspace", icon: Code2 },
];

/** Student: top bar, horizontal pill navigation, wide open canvas. */
export function StudentLayout() {
  return (
    <div className="min-h-screen bg-grid">
      <header className="sticky top-0 z-20 border-b border-ink-line bg-ink/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Logo to="/student" />
          <nav aria-label="Student" className="ml-2 flex gap-1 rounded-full border border-ink-line bg-ink-surface/70 p-1">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive }) => cn("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors", isActive ? "bg-violet text-white" : "text-text-muted hover:text-text")}>
                <Icon className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">{label}</span>
              </NavLink>
            ))}
          </nav>
          <UserMenu className="ml-auto" compact />
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6"><Outlet /></main>
    </div>
  );
}
