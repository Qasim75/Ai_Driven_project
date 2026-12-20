import { NavLink, Outlet } from "react-router-dom";
import { BookOpen, Code2, LayoutGrid, UserRound } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { UserMenu } from "./UserMenu";
import { cn } from "@/lib/cn";

const NAV = [
  { to: "/student", label: "Arena", icon: LayoutGrid, end: true },
  { to: "/student/problems", label: "Problems", icon: BookOpen },
  { to: "/student/workspace", label: "Workspace", icon: Code2 },
  { to: "/student/account", label: "Account", icon: UserRound },
];

/** Student: top bar, horizontal pill navigation, wide open canvas. */
export function StudentLayout() {
  return (
    <div className="min-h-screen bg-grid">
      <header className="sticky top-0 z-20 border-b border-ink-line bg-ink/80 backdrop-blur-xl">
        <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
          <Logo to="/student" />
          <UserMenu className="ml-auto sm:order-last" compact />
          <nav aria-label="Student" className="flex gap-1 rounded-full border border-ink-line bg-ink-surface/70 p-1 sm:ml-2">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive }) => cn("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors", isActive ? "bg-violet text-white" : "text-text-muted hover:text-text")}>
                <Icon className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6"><Outlet /></main>
    </div>
  );
}
