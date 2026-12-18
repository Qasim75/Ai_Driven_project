import type { LucideIcon } from "lucide-react";
import { AlertTriangle, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

export function EmptyState({ icon: Icon, title, children, action, className }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-xl border border-dashed border-ink-line px-6 py-10 text-center", className)}>
      <div className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-violet/10 text-violet-lav"><Icon className="h-5 w-5" aria-hidden /></div>
      <p className="font-display font-medium text-text">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = "Loading…", className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cn("flex items-center justify-center gap-2 py-10 text-sm text-text-muted", className)}>
      <Loader2 className="h-4 w-4 animate-spin text-violet" aria-hidden /> {label}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-bad/30 bg-bad/5 px-6 py-8 text-center">
      <AlertTriangle className="h-5 w-5 text-bad" aria-hidden />
      <p className="text-sm text-text">{message}</p>
      {onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function StatusDot({ state }: { state: "up" | "down" | "pending" }) {
  const c = state === "up" ? "bg-ok" : state === "down" ? "bg-bad" : "bg-text-muted";
  return (
    <span className="relative inline-flex h-2.5 w-2.5" aria-label={state}>
      {state === "up" && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60", c)} />}
      <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", c)} />
    </span>
  );
}
