import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { Logo } from "@/components/brand/Logo";
import { CodeRain } from "@/components/brand/CodeRain";

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_minmax(440px,520px)]">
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
      <main className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mb-10 lg:hidden"><Logo /></div>
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="w-full max-w-sm">
          <h1 className="text-3xl font-semibold">{title}</h1>
          <p className="mt-2 text-text-muted">{subtitle}</p>
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 text-sm text-text-muted">{footer}</div>}
        </motion.div>
      </main>
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return <div role="alert" className="rounded-lg border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-sm text-bad">{message}</div>;
}
