import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

/** Accessible modal: labelled, Escape closes, focus moves in and returns on close, background click closes. */
export function Dialog({ open, onClose, title, description, children, className, tone = "default" }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; children: ReactNode; className?: string; tone?: "default" | "danger";
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const t = setTimeout(() => panel.current?.querySelector<HTMLElement>("input,select,textarea,button:not([data-close])")?.focus(), 30);
    return () => { document.removeEventListener("keydown", onKey); clearTimeout(t); previous?.focus?.(); };
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink/80 backdrop-blur-sm" onClick={onClose} aria-hidden />
          <motion.div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId}
            initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.18 }}
            className={cn("relative w-full max-w-md rounded-2xl border bg-ink-surface p-6 shadow-2xl", tone === "danger" ? "border-bad/40" : "border-ink-line", className)}>
            <button data-close onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1 text-text-muted hover:bg-ink-raised hover:text-text"><X className="h-4 w-4" /></button>
            <h2 id={titleId} className="pr-8 text-lg font-semibold">{title}</h2>
            {description && <div className="mt-1 text-sm text-text-muted">{description}</div>}
            <div className="mt-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
