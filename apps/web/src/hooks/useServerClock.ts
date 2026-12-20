import { useEffect, useState } from "react";

/** Milliseconds left until `target`, measured on the server's clock (offset taken once from `serverTime`). */
export function useServerRemaining(target: string | undefined | null, serverTime: string | undefined | null) {
  const [now, setNow] = useState(Date.now());
  const [offset, setOffset] = useState(0);
  useEffect(() => { if (serverTime) setOffset(new Date(serverTime).getTime() - Date.now()); }, [serverTime]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!target) return null;
  return new Date(target).getTime() - (now + offset);
}

export function fmtRemaining(ms: number | null) {
  if (ms === null || ms <= 0) return null;
  const h = Math.floor(ms / 3600_000), m = Math.floor((ms % 3600_000) / 60_000), s = Math.floor((ms % 60_000) / 1000);
  return `${h > 0 ? `${h}h ` : ""}${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

/** Countdown text based on the server clock, or null once it has passed. */
export function useServerCountdown(target: string | undefined, serverTime: string | undefined) {
  return fmtRemaining(useServerRemaining(target, serverTime));
}
