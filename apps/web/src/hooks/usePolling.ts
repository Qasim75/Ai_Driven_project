import { useEffect, useRef } from "react";

/** Calls `tick` every `ms` while `active`; stops on unmount. Errors are swallowed (next tick retries). */
export function usePolling(active: boolean, tick: () => Promise<unknown> | void, ms = 1000) {
  const ref = useRef(tick);
  ref.current = tick;
  useEffect(() => {
    if (!active) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      try { await ref.current(); } catch { /* retry next tick */ }
      if (alive) timer = setTimeout(loop, ms);
    };
    timer = setTimeout(loop, ms);
    return () => { alive = false; clearTimeout(timer); };
  }, [active, ms]);
}
