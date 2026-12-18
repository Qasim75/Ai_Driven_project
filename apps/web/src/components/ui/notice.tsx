import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/cn";

const TONES = {
  error: { icon: XCircle, cls: "border-bad/30 bg-bad/10 text-bad" },
  success: { icon: CheckCircle2, cls: "border-ok/30 bg-ok/10 text-ok" },
  warn: { icon: AlertTriangle, cls: "border-warn/30 bg-warn/10 text-warn" },
  info: { icon: Info, cls: "border-violet/30 bg-violet/10 text-violet-lav" },
};

/** Inline message with icon. Errors are announced by screen readers. */
export function Notice({ tone, children, action, className }: { tone: keyof typeof TONES; children: ReactNode; action?: ReactNode; className?: string }) {
  const { icon: Icon, cls } = TONES[tone];
  return (
    <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} role={tone === "error" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-lg border px-3.5 py-3 text-sm", cls, className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="flex-1 text-text">{children}{action && <div className="mt-2">{action}</div>}</div>
    </motion.div>
  );
}
