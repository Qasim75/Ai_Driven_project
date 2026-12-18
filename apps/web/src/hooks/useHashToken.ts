import { useEffect, useState } from "react";

const readToken = () => new URLSearchParams(window.location.hash.slice(1)).get("token");

/**
 * Reads `#token=…` from the URL, then removes it from the address bar and history.
 * Email links put tokens in the fragment so they are never sent to (or logged by) any server.
 * The initializer must stay pure: React StrictMode calls it twice in development.
 */
export function useHashToken(): string | null {
  const [token] = useState(readToken);
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);
  return token;
}
