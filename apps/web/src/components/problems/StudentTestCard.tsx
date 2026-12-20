import { Link } from "react-router-dom";
import { CalendarClock, Clock, KeyRound, Lock, User } from "lucide-react";
import type { StudentTest } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { WindowBadge, fmtDateTime } from "./bits";

export function StudentTestCard({ t }: { t: StudentTest }) {
  return (
    <Link to={`/student/tests/${t.id}`} className="block rounded-2xl border border-ink-line bg-ink-surface/60 p-4 transition-colors hover:border-violet/50">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-medium leading-snug">{t.title}</h3>
        {t.archived ? <Badge tone="muted">archived</Badge> : <WindowBadge w={t.windowState} />}
      </div>
      <div className="mt-2 space-y-1 font-mono text-[11px] text-text-muted">
        <p className="flex items-center gap-1.5"><User className="h-3 w-3" aria-hidden />{t.teacher.name}</p>
        <p className="flex items-center gap-1.5"><CalendarClock className="h-3 w-3" aria-hidden />{fmtDateTime(t.startsAt)} → {fmtDateTime(t.endsAt)}</p>
        <p className="flex items-center gap-1.5"><Clock className="h-3 w-3" aria-hidden />{t.durationMinutes} min{t.problemCount !== undefined && ` · ${t.problemCount} problems`}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone={t.assignment.status === "JOINED" ? "ok" : "warn"}>{t.assignment.status === "JOINED" ? "joined" : "not joined"}</Badge>
        {t.requiresPassword && <Badge tone="muted"><Lock className="h-3 w-3" />password</Badge>}
        {t.assignment.source === "ACCESS_CODE" && <Badge tone="muted"><KeyRound className="h-3 w-3" />via code</Badge>}
      </div>
    </Link>
  );
}
