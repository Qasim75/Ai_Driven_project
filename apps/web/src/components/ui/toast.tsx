import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/cn";

type Tone = "success" | "error" | "info";
interface Toast { id: number; tone: Tone; text: string }
const ToastContext = createContext<((text: string, tone?: Tone) => void) | null>(null);
const ICON = { success: CheckCircle2, error: XCircle, info: Info };
const COLOR = { success: "text-ok", error: "text-bad", info: "text-violet-lav" };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((text: string, tone: Tone = "success") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, tone, text }]);
    setTimeout(() => dismiss(id), tone === "error" ? 6000 : 3500);
  }, [dismiss]);
  const value = useMemo(() => push, [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {createPortal(
        <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,360px)] flex-col gap-2" aria-live="polite">
          <AnimatePresence>
            {toasts.map((t) => {
              const Icon = ICON[t.tone];
              return (
                <motion.div key={t.id} layout initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 20 }}
                  role={t.tone === "error" ? "alert" : "status"}
                  className="pointer-events-auto flex items-start gap-3 rounded-xl border border-ink-line bg-ink-raised/95 px-4 py-3 text-sm shadow-2xl backdrop-blur">
                  <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", COLOR[t.tone])} aria-hidden />
                  <p className="flex-1">{t.text}</p>
                  <button onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="text-text-muted hover:text-text"><X className="h-4 w-4" /></button>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

/** Falls back to a no-op outside the provider (e.g. isolated component tests). */
export const useToast = () => useContext(ToastContext) ?? (() => undefined);
