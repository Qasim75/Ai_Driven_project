import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { LoginInput, PublicUser, RegisterInput } from "@vn/shared";
import { api, type ApiRequestError } from "./api";

interface AuthState {
  user: PublicUser | null;
  status: "loading" | "ready";
  login: (input: LoginInput & { portal?: "admin" }) => Promise<PublicUser>;
  register: (input: RegisterInput) => Promise<PublicUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [status, setStatus] = useState<AuthState["status"]>("loading");

  useEffect(() => {
    api<{ user: PublicUser | null }>("/auth/session")
      .then((r) => setUser(r.user))
      .catch((e: ApiRequestError) => console.warn(`Session check failed: ${e.message}`))
      .finally(() => setStatus("ready"));
  }, []);

  const login = useCallback(async (input: LoginInput & { portal?: "admin" }) => {
    const r = await api<{ user: PublicUser }>("/auth/login", { method: "POST", json: input });
    setUser(r.user);
    return r.user;
  }, []);
  const register = useCallback(async (input: RegisterInput) => {
    const r = await api<{ user: PublicUser }>("/auth/register", { method: "POST", json: input });
    setUser(r.user);
    return r.user;
  }, []);
  const logout = useCallback(async () => {
    try { await api("/auth/logout", { method: "POST" }); } finally { setUser(null); }
  }, []);

  const value = useMemo(() => ({ user, status, login, register, logout }), [user, status, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export { AuthContext };
