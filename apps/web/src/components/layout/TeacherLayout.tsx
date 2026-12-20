import { NavLink, Outlet } from "react-router-dom";
import { BookOpen, ClipboardList, Inbox, Library, LineChart, PenSquare, UserRound } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { UserMenu } from "./UserMenu";
import { cn } from "@/lib/cn";

const NAV = [
  { to: "/teacher", label: "Studio", icon: PenSquare, live: true },
  { to: "/teacher/problems", label: "Problems", icon: BookOpen, live: true },
  { to: "/teacher/bank", label: "Question bank", icon: Library, live: true },
  { to: "/teacher/tests", label: "Tests", icon: ClipboardList, live: true },
  { label: "Submissions", icon: Inbox },
  { label: "Performance", icon: LineChart },
  { to: "/teacher/account", label: "Account", icon: UserRound, live: true },
];

/** Teacher: left "studio" rail with authoring sections; later modules enable the greyed items. */
export function TeacherLayout() {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col border-b border-ink-line bg-ink-surface md:sticky md:top-0 md:h-screen md:w-60 md:border-b-0 md:border-r">
        <div className="flex h-16 items-center px-5"><Logo to="/teacher" suffix="studio" /></div>
        <nav aria-label="Teacher" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
          {NAV.map(({ to, label, icon: Icon, live }) =>
            live && to ? (
              <NavLink key={label} to={to} end={to === "/teacher"} className={({ isActive }) => cn("flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm", isActive ? "bg-violet/15 text-violet-lav" : "text-text-muted hover:bg-ink-raised hover:text-text")}>
                <Icon className="h-4 w-4" aria-hidden />{label}
              </NavLink>
            ) : (
              <span key={label} aria-disabled className="flex cursor-not-allowed items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm text-text-muted/50" title="Available in a later module">
                <Icon className="h-4 w-4" aria-hidden />{label}<span className="ml-auto hidden font-mono text-[10px] md:inline">soon</span>
              </span>
            ),
          )}
        </nav>
        <div className="mt-auto hidden border-t border-ink-line p-4 md:block"><UserMenu /></div>
      </aside>
      <main className="min-w-0 flex-1 px-5 py-8 sm:px-8"><Outlet /></main>
    </div>
  );
}
