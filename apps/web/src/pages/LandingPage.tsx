import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { ArrowRight, Brain, CheckCircle2, Code2, FlaskConical, GaugeCircle, ShieldAlert, Sparkles, Terminal, Users } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { CodeRain } from "@/components/brand/CodeRain";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const fadeUp = { initial: { opacity: 0, y: 18 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: "-60px" }, transition: { duration: 0.5 } };

const FEATURES = [
  { icon: Code2, title: "Browser code editor", body: "A real editor with syntax highlighting, so students write code where they submit it." },
  { icon: FlaskConical, title: "Hidden test cases", body: "Teachers attach visible and hidden cases. A solution passes only when it is actually correct." },
  { icon: Brain, title: "AI Judge review", body: "Beyond pass/fail: readability, complexity and approach, explained in plain language." },
  { icon: ShieldAlert, title: "Hard-code detection", body: "Flags answers that print expected outputs instead of solving the problem." },
  { icon: Users, title: "Three focused workspaces", body: "Students practise, teachers author and grade, admins run the platform. Each has its own space." },
  { icon: GaugeCircle, title: "Progress you can read", body: "Solved counts, streaks and per-problem history for students and their teachers." },
];

const STEPS = [
  ["01", "Teacher publishes", "A problem with a statement, limits and a set of test cases."],
  ["02", "Student solves", "Writes a solution in the browser editor and submits it."],
  ["03", "Runner executes", "Code runs in an isolated sandbox against every case."],
  ["04", "AI Judge reviews", "Quality, complexity and suspicious patterns, with a written verdict."],
];

const LANGS = ["Python", "C++", "Java", "JavaScript", "C", "TypeScript"];

export function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-hidden">
      <header className="fixed inset-x-0 top-0 z-30 border-b border-ink-line/60 bg-ink/70 backdrop-blur-xl">
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5" aria-label="Main">
          <Logo />
          <div className="hidden items-center gap-7 text-sm text-text-muted md:flex">
            <a href="#features" className="hover:text-text">Features</a>
            <a href="#how" className="hover:text-text">How it works</a>
            <a href="#ai-judge" className="hover:text-text">AI Judge</a>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>Sign in</Link>
            <Link to="/register" className={buttonVariants({ size: "sm" })}>Get started</Link>
          </div>
        </nav>
      </header>

      {/* HERO: split layout, terminal verdict card on the right */}
      <section className="relative bg-grid pt-32 pb-24">
        <CodeRain />
        <div className="absolute left-1/2 top-24 -z-0 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-violet/20 blur-[120px]" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 lg:grid-cols-[1.15fr_.85fr]">
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <Badge><Sparkles className="h-3 w-3" /> AI Coding Arena</Badge>
            <h1 className="mt-6 text-5xl font-semibold leading-[1.05] sm:text-6xl">
              Write code.<br />Face the tests.<br /><span className="text-gradient">Get judged fairly.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-text-muted">
              Violet Nexus is an online judge for courses: teachers publish problems, students solve them in the browser,
              and every submission is checked by test cases and reviewed by an AI judge.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link to="/register" className={buttonVariants({ size: "lg" })}>Get Started <ArrowRight className="h-4 w-4" /></Link>
              <a href="#features" className={buttonVariants({ variant: "secondary", size: "lg" })}>Explore Platform</a>
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.7, delay: 0.15 }}
            className="glass relative rounded-2xl p-5 shadow-glow" aria-label="Example verdict preview">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-bad/70" /><span className="h-2.5 w-2.5 rounded-full bg-warn/70" /><span className="h-2.5 w-2.5 rounded-full bg-ok/70" /></div>
              <span className="label">example verdict</span>
            </div>
            <pre className="font-mono text-[13px] leading-6 text-text-muted"><code>
<span className="text-violet-lav">def</span> <span className="text-text">two_sum</span>(nums, target):{"\n"}
{"    "}seen = {"{}"}{"\n"}
{"    "}<span className="text-violet-lav">for</span> i, x <span className="text-violet-lav">in</span> enumerate(nums):{"\n"}
{"        "}<span className="text-violet-lav">if</span> target - x <span className="text-violet-lav">in</span> seen:{"\n"}
{"            "}<span className="text-violet-lav">return</span> [seen[target - x], i]{"\n"}
{"        "}seen[x] = i
            </code></pre>
            <div className="mt-4 space-y-2 border-t border-ink-line pt-4 font-mono text-xs">
              <div className="flex justify-between"><span className="text-text-muted">tests</span><span className="text-ok">12 / 12 passed</span></div>
              <div className="flex justify-between"><span className="text-text-muted">complexity</span><span className="text-text">O(n) time · O(n) space</span></div>
              <div className="flex justify-between"><span className="text-text-muted">hard-coding</span><span className="text-ok">none detected</span></div>
              <div className="flex justify-between"><span className="text-text-muted">ai score</span><span className="text-violet-lav">9.1 / 10</span></div>
            </div>
            <span className="cursor absolute bottom-5 right-5 h-4 w-2 animate-blink bg-violet" aria-hidden />
          </motion.div>
        </div>
      </section>

      {/* FEATURES: offset two-column list, not a card grid */}
      <section id="features" className="mx-auto max-w-6xl px-5 py-24">
        <motion.div {...fadeUp} className="grid gap-12 lg:grid-cols-[.8fr_1.2fr]">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <p className="label">Features</p>
            <h2 className="mt-3 text-3xl font-semibold sm:text-4xl">An arena built for coursework, not contests.</h2>
            <p className="mt-4 text-text-muted">Everything a programming course needs to set, solve and grade code, in one place.</p>
          </div>
          <ul className="divide-y divide-ink-line border-y border-ink-line">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <li key={title} className="group flex gap-5 py-6 transition-colors hover:bg-ink-surface/40">
                <Icon className="mt-1 h-5 w-5 shrink-0 text-violet transition-transform group-hover:scale-110" aria-hidden />
                <div><h3 className="font-medium">{title}</h3><p className="mt-1 text-sm text-text-muted">{body}</p></div>
              </li>
            ))}
          </ul>
        </motion.div>
      </section>

      {/* HOW IT WORKS: horizontal pipeline */}
      <section id="how" className="border-y border-ink-line bg-ink-surface/40 py-24">
        <div className="mx-auto max-w-6xl px-5">
          <motion.div {...fadeUp}><p className="label">How it works</p><h2 className="mt-3 text-3xl font-semibold sm:text-4xl">From problem to verdict in four stages.</h2></motion.div>
          <ol className="relative mt-14 grid gap-8 md:grid-cols-4">
            <div className="absolute left-0 right-0 top-5 hidden h-px bg-gradient-to-r from-violet/0 via-violet/60 to-violet/0 md:block" aria-hidden />
            {STEPS.map(([n, t, b], i) => (
              <motion.li key={n} {...fadeUp} transition={{ duration: 0.5, delay: i * 0.08 }} className="relative">
                <span className="relative z-10 grid h-10 w-10 place-items-center rounded-full border border-violet/50 bg-ink font-mono text-sm text-violet-lav">{n}</span>
                <h3 className="mt-5 font-medium">{t}</h3><p className="mt-1 text-sm text-text-muted">{b}</p>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      {/* AI JUDGE */}
      <section id="ai-judge" className="mx-auto max-w-6xl px-5 py-24">
        <motion.div {...fadeUp} className="relative overflow-hidden rounded-3xl border border-violet/30 bg-gradient-to-br from-violet-deep/30 via-ink-surface to-ink p-8 sm:p-12">
          <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-violet/25 blur-3xl" aria-hidden />
          <div className="relative grid gap-10 lg:grid-cols-2">
            <div>
              <Badge><Brain className="h-3 w-3" /> AI Judge</Badge>
              <h2 className="mt-4 text-3xl font-semibold sm:text-4xl">A second reviewer for every submission.</h2>
              <p className="mt-4 text-text-muted">Test cases tell you whether code works. The AI Judge looks at how it works, and gives students feedback a teacher would.</p>
            </div>
            <ul className="space-y-3">
              {["Correctness reasoning beyond test output", "Time and space complexity estimate", "Code quality and readability notes", "Suspicious hard-coded outputs flagged for the teacher"].map((t) => (
                <li key={t} className="flex items-start gap-3 rounded-xl border border-ink-line bg-ink/50 px-4 py-3 text-sm"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />{t}</li>
              ))}
            </ul>
          </div>
        </motion.div>
      </section>

      {/* LANGUAGES + DEMO STATS */}
      <section className="mx-auto grid max-w-6xl gap-16 px-5 pb-24 lg:grid-cols-2">
        <motion.div {...fadeUp}>
          <p className="label">Supported languages</p>
          <h2 className="mt-3 text-2xl font-semibold">Planned language support</h2>
          <div className="mt-6 flex flex-wrap gap-2">
            {LANGS.map((l) => <span key={l} className="inline-flex items-center gap-2 rounded-lg border border-ink-line bg-ink-surface px-3.5 py-2 font-mono text-sm"><Terminal className="h-3.5 w-3.5 text-violet" aria-hidden />{l}</span>)}
          </div>
        </motion.div>
        <motion.div {...fadeUp} aria-labelledby="stats-heading">
          <div className="flex items-center gap-3"><p className="label" id="stats-heading">Platform statistics</p><Badge tone="warn">Demo values</Badge></div>
          <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-ink-line bg-ink-line">
            {[["1,240", "Problems solved"], ["86", "Published problems"], ["320", "Active students"], ["6", "Languages"]].map(([v, k]) => (
              <div key={k} className="bg-ink-surface p-6"><dd className="font-display text-3xl font-semibold text-gradient">{v}</dd><dt className="mt-1 text-sm text-text-muted">{k}</dt></div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-text-muted">Illustrative figures only, not live data.</p>
        </motion.div>
      </section>

      <footer className="border-t border-ink-line">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-10 sm:flex-row sm:items-center">
          <Logo />
          <p className="text-sm text-text-muted">AI-Driven Software Development · Semester project · {new Date().getFullYear()}</p>
          <Link to="/admin/login" className="text-sm text-text-muted hover:text-violet-lav">Admin portal</Link>
        </div>
      </footer>
    </div>
  );
}
