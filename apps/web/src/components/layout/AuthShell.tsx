import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { BookOpenCheck, FlaskConical, Sparkles } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { CodeRain } from "@/components/brand/CodeRain";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/lib/cn";

/** Student / general auth: code rain on the left, form on the right. */
function StudentAside() {
  return (
    <aside className="relative hidden overflow-hidden border-r border-ink-line bg-grid lg:block">
      <CodeRain columns={6} />
      <div className="absolute inset-0 bg-gradient-to-br from-violet-deep/25 via-transparent to-ink" aria-hidden />
      <div className="relative flex h-full flex-col justify-between p-12">
        <Logo />
        <blockquote className="max-w-md">
          <p className="font-display text-3xl font-medium leading-snug">“Every accepted verdict is earned. Every hidden case counts.”</p>
          <footer className="label mt-5">The arena rule</footer>
        </blockquote>
      </div>
    </aside>
  );
}

/** Teacher auth: a calm "studio desk" with a problem sheet, mirrored to the right side. */
function TeacherAside() {
  return (
    <aside className="relative hidden overflow-hidden border-l border-ink-line bg-ink-surface lg:block">
      <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-violet/15 blur-3xl" aria-hidden />
      <div className="relative flex h-full flex-col justify-between p-12">
        <Logo suffix="studio" />
        <div className="space-y-4" aria-hidden>
          <div className="max-w-md rotate-[-1.5deg] rounded-2xl border border-ink-line bg-ink p-6 shadow-2xl">
            <p className="label">Problem 04 · draft</p>
            <p className="mt-2 font-display text-xl font-medium">Longest balanced substring</p>
            <div className="mt-4 space-y-2">{[90, 75, 82, 40].map((w, i) => <div key={i} className="h-2 rounded-full bg-ink-raised" style={{ width: `${w}%` }} />)}</div>
            <div className="mt-5 flex gap-2 font-mono text-[11px]">
              <span className="rounded-md border border-ok/30 bg-ok/10 px-2 py-1 text-ok">6 visible cases</span>
              <span className="rounded-md border border-violet/30 bg-violet/10 px-2 py-1 text-violet-lav">14 hidden</span>
            </div>
          </div>
          <div className="ml-16 flex max-w-sm rotate-[1deg] items-center gap-3 rounded-xl border border-ink-line bg-ink-raised/70 px-4 py-3 text-sm">
            <Sparkles className="h-4 w-4 text-violet-lav" /> AI Judge flagged 2 suspicious submissions
          </div>
        </div>
        <ul className="space-y-2 text-sm text-text-muted">
          <li className="flex items-center gap-2"><BookOpenCheck className="h-4 w-4 text-violet" />Author problems and tests</li>
          <li className="flex items-center gap-2"><FlaskConical className="h-4 w-4 text-violet" />Review verdicts with AI insight</li>
        </ul>
      </div>
    </aside>
  );
}

export function AuthShell({ title, subtitle, children, footer, variant = "student" }: {
  title: string; subtitle: ReactNode; children: ReactNode; footer?: ReactNode; variant?: "student" | "teacher";
}) {
  const teacher = variant === "teacher";
  return (
    <div className={cn("grid min-h-screen", teacher ? "lg:grid-cols-[minmax(440px,520px)_1fr]" : "lg:grid-cols-[1fr_minmax(440px,520px)]")}>
      {!teacher && <StudentAside />}
      <main className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mb-10 lg:hidden"><Logo suffix={teacher ? "studio" : undefined} /></div>
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="w-full max-w-sm">
          {teacher && <p className="label mb-3">Teacher studio</p>}
          <h1 className="text-3xl font-semibold">{title}</h1>
          <div className="mt-2 text-text-muted">{subtitle}</div>
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 text-sm text-text-muted">{footer}</div>}
        </motion.div>
      </main>
      {teacher && <TeacherAside />}
    </div>
  );
}

export function FormError({ message, action }: { message: string | null; action?: ReactNode }) {
  if (!message) return null;
  return <Notice tone="error" action={action}>{message}</Notice>;
}
