import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { LoginInput, PublicUser } from "@vn/shared";
import { api, type ApiRequestError } from "./api";

interface AuthState {
  user: PublicUser | null;
  /** "error": the session check failed for a server/network reason; we don't know if the user is signed in. */
  status: "loading" | "ready" | "error";
  login: (input: LoginInput) => Promise<PublicUser>;
  logout: () => Promise<void>;
  /** Re-reads the session (e.g. after a profile update). */
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [status, setStatus] = useState<AuthState["status"]>("loading");

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ user: PublicUser | null }>("/auth/session");
      setUser(r.user);
      setStatus("ready");
    } catch (e) {
      // Don't treat a 429/5xx/network failure as "signed out": that would bounce users to the login page.
      console.warn(`Session check failed: ${(e as ApiRequestError).message}`);
      setStatus((s) => (s === "ready" ? s : "error"));
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const login = useCallback(async (input: LoginInput) => {
    const r = await api<{ user: PublicUser }>("/auth/login", { method: "POST", json: input });
    setUser(r.user);
    return r.user;
  }, []);
  const logout = useCallback(async () => {
    try { await api("/auth/logout", { method: "POST" }); } finally { setUser(null); }
  }, []);

  const value = useMemo(() => ({ user, status, login, logout, refresh }), [user, status, login, logout, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export { AuthContext };
