import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";

export function Logo({ to = "/", className, suffix }: { to?: string; className?: string; suffix?: string }) {
  return (
    <Link to={to} className={cn("group inline-flex items-center gap-2.5", className)} aria-label="Violet Nexus home">
      <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
        <rect width="32" height="32" rx="9" className="fill-ink-raised" />
        <path d="M8 9l8 15 8-15" fill="none" stroke="#8B5CF6" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="transition-all group-hover:stroke-[#C4B5FD]" />
        <circle cx="16" cy="9" r="2.2" fill="#C4B5FD" />
      </svg>
      <span className="font-display text-[15px] font-semibold tracking-tight">
        Violet<span className="text-violet-lav">Nexus</span>
        {suffix && <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.2em] text-text-muted">{suffix}</span>}
      </span>
    </Link>
  );
}
