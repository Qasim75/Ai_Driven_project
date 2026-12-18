import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { PublicUser } from "@vn/shared";
import { AuthContext } from "@/lib/auth";

export function renderWithAuth(ui: ReactNode, { user = null, path = "/", routes }: { user?: PublicUser | null; path?: string; routes?: ReactNode } = {}) {
  const value = { user, status: "ready" as const, login: vi.fn(), register: vi.fn(), logout: vi.fn() };
  return { ...render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{routes ? <Routes>{routes}</Routes> : ui}</MemoryRouter>
    </AuthContext.Provider>,
  ), auth: value };
}

export const fakeUser = (role: PublicUser["role"]): PublicUser => ({ id: "u1", name: "Ada Lovelace", email: "ada@test.dev", role, emailVerified: false, createdAt: new Date().toISOString() });
