import type { Difficulty, ProblemStatus, TestWindowState } from "@vn/shared";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

const DIFF = { EASY: "ok", MEDIUM: "warn", HARD: "bad" } as const;
export const DifficultyBadge = ({ d }: { d: Difficulty }) => <Badge tone={DIFF[d]}>{d.toLowerCase()}</Badge>;

const STATUS = { DRAFT: "muted", PUBLISHED: "ok", ARCHIVED: "bad" } as const;
export const StatusBadge = ({ s }: { s: ProblemStatus | "DRAFT" | "PUBLISHED" | "ARCHIVED" }) => <Badge tone={STATUS[s]}>{s.toLowerCase()}</Badge>;

const WIN = { UPCOMING: ["warn", "upcoming"], OPEN: ["ok", "open now"], CLOSED: ["muted", "closed"] } as const;
export const WindowBadge = ({ w }: { w: TestWindowState }) => <Badge tone={WIN[w][0]}>{WIN[w][1]}</Badge>;

export const TagList = ({ tags, className }: { tags: string[]; className?: string }) => (
  <div className={cn("flex flex-wrap gap-1", className)}>
    {tags.map((t) => <span key={t} className="rounded-md bg-ink-raised px-1.5 py-0.5 font-mono text-[11px] text-text-muted">{t}</span>)}
  </div>
);

export const fmtDate = (s: string) => new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
export const fmtDateTime = (s: string) => new Date(s).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Pre-formatted test-case text with visible line breaks; long content scrolls. */
export const CaseBlock = ({ label, value }: { label: string; value: string }) => (
  <div className="min-w-0">
    <p className="label mb-1">{label}</p>
    <pre className="max-h-48 overflow-auto rounded-lg border border-ink-line bg-ink px-3 py-2 font-mono text-[12.5px] leading-5 text-text">{value || <span className="text-text-muted">(empty)</span>}</pre>
  </div>
);
