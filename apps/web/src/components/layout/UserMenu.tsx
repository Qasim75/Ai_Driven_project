import { LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

export function UserMenu({ compact, className }: { compact?: boolean; className?: string }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;
  const onLogout = async () => {
    const admin = user.role === "ADMIN";
    await logout();
    navigate(admin ? "/admin/login" : "/login", { replace: true });
  };
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet to-violet-deep font-display text-sm font-semibold" aria-hidden>{initials(user.name)}</div>
      {!compact && <div className="min-w-0 text-sm leading-tight"><p className="truncate font-medium">{user.name}</p><p className="truncate text-xs text-text-muted">{user.email}</p></div>}
      <button onClick={onLogout} className="rounded-lg p-2 text-text-muted transition-colors hover:bg-ink-raised hover:text-bad" aria-label="Sign out" title="Sign out">
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}
