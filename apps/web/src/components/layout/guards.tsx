import { Navigate, Outlet, useLocation } from "react-router-dom";
import { ROLE_HOME, type RoleName } from "@vn/shared";
import { useAuth } from "@/lib/auth";
import { LoadingState } from "@/components/ui/states";

/**
 * Frontend route guard. UX only: the API enforces the same rules server-side
 * (requireAuth + requireRole), so bypassing this cannot expose protected data.
 */
export function RequireRole({ roles }: { roles: RoleName[] }) {
  const { user, status } = useAuth();
  const location = useLocation();
  if (status === "loading") return <LoadingState label="Checking your session…" className="min-h-screen" />;
  if (!user) {
    const to = roles.length === 1 && roles[0] === "ADMIN" ? "/admin/login" : "/login";
    return <Navigate to={to} replace state={{ from: location.pathname }} />;
  }
  if (!roles.includes(user.role)) return <Navigate to={ROLE_HOME[user.role]} replace />;
  return <Outlet />;
}

/** Sends signed-in users away from login/register pages. */
export function GuestOnly() {
  const { user, status } = useAuth();
  if (status === "loading") return <LoadingState className="min-h-screen" />;
  if (user) return <Navigate to={ROLE_HOME[user.role]} replace />;
  return <Outlet />;
}
