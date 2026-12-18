import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const badge = cva("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider", {
  variants: {
    tone: {
      violet: "bg-violet/15 text-violet-lav border border-violet/30",
      ok: "bg-ok/10 text-ok border border-ok/30",
      bad: "bg-bad/10 text-bad border border-bad/30",
      muted: "bg-ink-raised text-text-muted border border-ink-line",
      warn: "bg-warn/10 text-warn border border-warn/30",
    },
  },
  defaultVariants: { tone: "violet" },
});

export const Badge = ({ className, tone, ...p }: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) => (
  <span className={cn(badge({ tone }), className)} {...p} />
);
