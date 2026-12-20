import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

export interface TabDef<K extends string> { key: K; label: string; icon?: LucideIcon; badge?: string | number; tone?: "ok" | "bad" | "warn" }

/** Underline tabs that scroll horizontally on small screens. */
export function Tabs<K extends string>({ tabs, value, onChange, label }: { tabs: TabDef<K>[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto border-b border-ink-line px-1">
      {tabs.map(({ key, label: l, icon: Icon, badge, tone }) => (
        <button key={key} role="tab" aria-selected={value === key} onClick={() => onChange(key)}
          className={cn("relative flex shrink-0 items-center gap-2 px-3 py-2.5 text-sm transition-colors", value === key ? "text-text" : "text-text-muted hover:text-text")}>
          {Icon && <Icon className="h-4 w-4" aria-hidden />}{l}
          {badge !== undefined && <span className={cn("rounded-full px-1.5 font-mono text-[10px]", tone === "ok" ? "bg-ok/15 text-ok" : tone === "bad" ? "bg-bad/15 text-bad" : tone === "warn" ? "bg-warn/15 text-warn" : "bg-ink-raised text-text-muted")}>{badge}</span>}
          {value === key && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-violet" aria-hidden />}
        </button>
      ))}
    </div>
  );
}

/** Pill segmented control for filters. */
export function Segmented<K extends string>({ options, value, onChange, label }: { options: { value: K; label: string }[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex gap-1 rounded-lg border border-ink-line bg-ink-surface p-1">
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cn("rounded-md px-3 py-1.5 font-mono text-xs uppercase tracking-wider", value === o.value ? "bg-violet text-white" : "text-text-muted hover:text-text")}>{o.label}</button>
      ))}
    </div>
  );
}
