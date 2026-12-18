import { useEffect, useState } from "react";
import { Search, Users } from "lucide-react";
import { ROLES } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import type { AdminUser, Paged } from "./types";

export function AdminUsersPage() {
  const { user: me } = useAuth();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => { const t = setTimeout(() => { setDebounced(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const params = new URLSearchParams({ page: String(page), pageSize: "20", ...(role ? { role } : {}), ...(debounced ? { q: debounced } : {}) });
  const { data, error, loading, reload } = useApi<Paged<AdminUser>>(`/users?${params}`);

  async function toggle(u: AdminUser) {
    setBusyId(u.id); setActionError(null);
    try { await api(`/users/${u.id}/status`, { method: "PATCH", json: { isActive: !u.isActive } }); reload(); }
    catch (e) { setActionError((e as Error).message); }
    finally { setBusyId(null); }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-5">
      <div><p className="label">control center</p><h1 className="mt-1 text-2xl font-semibold">User management</h1></div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" aria-hidden />
          <Input aria-label="Search users" placeholder="Search name or email" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select aria-label="Filter by role" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className="h-11 rounded-lg border border-ink-line bg-ink-surface px-3 font-mono text-sm">
          <option value="">All roles</option>{ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </div>
      {actionError && <ErrorState message={actionError} />}
      {loading && !data ? <LoadingState /> : error ? <ErrorState message={error} onRetry={reload} /> : data && data.items.length === 0 ? (
        <EmptyState icon={Users} title="No users match">Try a different search or role filter.</EmptyState>
      ) : data && (
        <div className="overflow-x-auto rounded-xl border border-ink-line">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-ink-surface font-mono text-[11px] uppercase tracking-wider text-text-muted">
              <tr><th className="px-4 py-2.5 font-normal">User</th><th className="px-4 py-2.5 font-normal">Role</th><th className="px-4 py-2.5 font-normal">Status</th><th className="px-4 py-2.5 font-normal">Last login</th><th className="px-4 py-2.5" /></tr>
            </thead>
            <tbody className="divide-y divide-ink-line">
              {data.items.map((u) => (
                <tr key={u.id} className="hover:bg-ink-surface/50">
                  <td className="px-4 py-3"><p className="font-medium">{u.name}</p><p className="text-xs text-text-muted">{u.email}</p></td>
                  <td className="px-4 py-3"><Badge tone={u.role === "ADMIN" ? "ok" : u.role === "TEACHER" ? "violet" : "muted"}>{u.role}</Badge></td>
                  <td className="px-4 py-3"><Badge tone={u.isActive ? "ok" : "bad"}>{u.isActive ? "active" : "disabled"}</Badge></td>
                  <td className="px-4 py-3 font-mono text-xs text-text-muted">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "never"}</td>
                  <td className="px-4 py-3 text-right">
                    {u.id !== me?.id && <Button size="sm" variant={u.isActive ? "danger" : "secondary"} loading={busyId === u.id} onClick={() => toggle(u)}>{u.isActive ? "Deactivate" : "Activate"}</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && pages > 1 && (
        <div className="flex items-center justify-end gap-2 font-mono text-xs">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</Button>
          <span className="text-text-muted">{page} / {pages}</span>
          <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}
