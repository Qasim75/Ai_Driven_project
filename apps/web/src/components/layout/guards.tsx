import { Navigate, Outlet, useLocation } from "react-router-dom";
import { ROLE_HOME, type RoleName } from "@vn/shared";
import { useAuth } from "@/lib/auth";
import { ErrorState, LoadingState } from "@/components/ui/states";

/**
 * Frontend route guard. UX only: the API enforces the same rules server-side
 * (requireAuth + requireRole), so bypassing this cannot expose protected data.
 */
export function RequireRole({ roles }: { roles: RoleName[] }) {
  const { user, status, refresh } = useAuth();
  const location = useLocation();
  if (status === "loading") return <LoadingState label="Checking your session…" className="min-h-screen" />;
  if (status === "error") return <SessionError onRetry={refresh} />;
  if (!user) {
    const only = roles.length === 1 ? roles[0] : null;
    const to = only === "ADMIN" ? "/admin/login" : only === "TEACHER" ? "/teacher/login" : "/login";
    return <Navigate to={to} replace state={{ from: location.pathname }} />;
  }
  if (!roles.includes(user.role)) return <Navigate to={ROLE_HOME[user.role]} replace />;
  return <Outlet />;
}

/** Sends signed-in users away from login/register pages. */
function SessionError({ onRetry }: { onRetry: () => void }) {
  return <div className="grid min-h-screen place-items-center px-6"><div className="w-full max-w-md"><ErrorState message="We couldn't check your session. The server may be busy or unreachable." onRetry={onRetry} /></div></div>;
}

export function GuestOnly() {
  const { user, status } = useAuth();
  if (status === "loading") return <LoadingState className="min-h-screen" />;
  if (user) return <Navigate to={ROLE_HOME[user.role]} replace />;
  return <Outlet />;
}
