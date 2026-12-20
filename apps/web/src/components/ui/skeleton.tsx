import { cn } from "@/lib/cn";

export const Skeleton = ({ className }: { className?: string }) => <div className={cn("animate-pulse rounded-md bg-ink-raised/80", className)} aria-hidden />;

/** Table-shaped placeholder while a list loads. */
export function TableSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div role="status" aria-label="Loading" className="overflow-hidden rounded-xl border border-ink-line">
      <div className="h-10 bg-ink-surface" />
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex gap-6 border-t border-ink-line px-4 py-4">
          {Array.from({ length: cols }, (_, c) => <Skeleton key={c} className={cn("h-4", c === 0 ? "w-1/3" : "w-20")} />)}
        </div>
      ))}
    </div>
  );
}
