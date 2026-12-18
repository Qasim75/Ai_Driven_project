import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Eye, MailPlus, Pencil, Power, Search, Trash2, Upload, UserPlus, Users } from "lucide-react";
import type { UserStats } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import { API_BASE, api } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import type { AdminUser, Paged } from "./types";
import { CreateUserDialog, DeleteUserDialog, EditUserDialog, UserDetailDialog } from "./UserDialogs";

const ROLE_TABS = [{ v: "", l: "Everyone" }, { v: "STUDENT", l: "Students" }, { v: "TEACHER", l: "Teachers" }, { v: "ADMIN", l: "Admins" }];
const STATUS_TONE = { active: "ok", inactive: "bad", pending: "warn" } as const;

function IconButton({ label, onClick, icon: Icon, danger, busy }: { label: string; onClick: () => void; icon: typeof Eye; danger?: boolean; busy?: boolean }) {
  return (
    <button onClick={onClick} disabled={busy} aria-label={label} title={label}
      className={cn("rounded-md p-1.5 text-text-muted transition-colors disabled:opacity-40", danger ? "hover:bg-bad/15 hover:text-bad" : "hover:bg-ink-raised hover:text-text")}>
      <Icon className="h-4 w-4" />
    </button>
  );
}

export function AdminUsersPage() {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [flash, setFlash] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState<AdminUser | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);

  useEffect(() => { const t = setTimeout(() => { setDebounced(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const filters = new URLSearchParams({ ...(role ? { role } : {}), ...(status ? { status } : {}), ...(debounced ? { q: debounced } : {}) });
  const list = useApi<Paged<AdminUser>>(`/users?${filters}&page=${page}&pageSize=15`);
  const stats = useApi<{ stats: UserStats }>("/users/stats");
  const reloadAll = () => { list.reload(); stats.reload(); };
  const done = (text: string) => { setFlash({ tone: "success", text }); reloadAll(); };

  async function act(u: AdminUser, fn: () => Promise<unknown>, text: string) {
    setBusyId(u.id); setFlash(null);
    try { await fn(); done(text); } catch (e) { setFlash({ tone: "error", text: (e as Error).message }); } finally { setBusyId(null); }
  }

  const s = stats.data?.stats;
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="label">control center</p><h1 className="mt-1 text-2xl font-semibold">User management</h1></div>
        <div className="flex flex-wrap gap-2">
          <a href={`${API_BASE}/users/export.csv?${filters}`} className={buttonVariants({ variant: "ghost", size: "sm" })}><Download className="h-4 w-4" />Export CSV</a>
          <Link to="/admin/users/import" className={buttonVariants({ variant: "secondary", size: "sm" })}><Upload className="h-4 w-4" />Import students</Link>
          <Button size="sm" onClick={() => setCreating(true)}><UserPlus className="h-4 w-4" />Create user</Button>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-ink-line bg-ink-line sm:grid-cols-5" aria-label="User overview">
        {([["Students", s?.students], ["Teachers", s?.teachers], ["Active", s?.active], ["Inactive", s?.inactive], ["Pending invites", s?.pendingInvitations]] as const).map(([k, v]) => (
          <div key={k} className="bg-ink-surface p-4"><dt className="font-mono text-[11px] uppercase tracking-wider text-text-muted">{k}</dt><dd className="mt-1 font-display text-2xl font-semibold">{v ?? "…"}</dd></div>
        ))}
      </dl>

      {flash && <Notice tone={flash.tone}>{flash.text}</Notice>}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex gap-1 rounded-lg border border-ink-line bg-ink-surface p-1" role="tablist" aria-label="Filter by role">
          {ROLE_TABS.map((t) => (
            <button key={t.l} role="tab" aria-selected={role === t.v} onClick={() => { setRole(t.v); setPage(1); }}
              className={cn("rounded-md px-3 py-1.5 font-mono text-xs uppercase tracking-wider", role === t.v ? "bg-violet text-white" : "text-text-muted hover:text-text")}>{t.l}</button>
          ))}
        </div>
        <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-10 rounded-lg border border-ink-line bg-ink-surface px-3 text-sm">
          <option value="">Any status</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="pending">Invitation pending</option>
        </select>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" aria-hidden />
          <Input aria-label="Search users" placeholder="Search name or email" className="h-10 pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {list.loading && !list.data ? <LoadingState /> : list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : list.data && list.data.items.length === 0 ? (
        <EmptyState icon={Users} title="No users match" action={<Button size="sm" variant="secondary" onClick={() => setCreating(true)}>Create a user</Button>}>Try another search, role or status.</EmptyState>
      ) : list.data && (
        <div className="overflow-x-auto rounded-xl border border-ink-line">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-ink-surface font-mono text-[11px] uppercase tracking-wider text-text-muted">
              <tr><th className="px-4 py-2.5 font-normal">User</th><th className="px-4 py-2.5 font-normal">Role</th><th className="px-4 py-2.5 font-normal">Status</th><th className="px-4 py-2.5 font-normal">Registered</th><th className="px-4 py-2.5 font-normal">Last login</th><th className="px-4 py-2.5 text-right font-normal">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-ink-line">
              {list.data.items.map((u) => {
                const isAdmin = u.role === "ADMIN";
                return (
                  <tr key={u.id} className="transition-colors hover:bg-ink-surface/50">
                    <td className="px-4 py-3"><p className="font-medium">{u.name}</p><p className="text-xs text-text-muted">{u.email}</p></td>
                    <td className="px-4 py-3"><Badge tone={isAdmin ? "ok" : u.role === "TEACHER" ? "violet" : "muted"}>{u.role}</Badge></td>
                    <td className="px-4 py-3"><Badge tone={STATUS_TONE[u.status]}>{u.status}</Badge></td>
                    <td className="px-4 py-3 font-mono text-xs text-text-muted">{new Date(u.createdAt).toLocaleDateString()}</td>
                    <td className="px-4 py-3 font-mono text-xs text-text-muted">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : "never"}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-0.5">
                        <IconButton label={`View ${u.name}`} icon={Eye} onClick={() => setViewing(u.id)} />
                        {!isAdmin && <>
                          <IconButton label={`Edit ${u.name}`} icon={Pencil} onClick={() => setEditing(u)} />
                          {u.status === "pending" && <IconButton label={`Resend invitation to ${u.name}`} icon={MailPlus} busy={busyId === u.id}
                            onClick={() => act(u, () => api(`/users/${u.id}/invitation`, { method: "POST" }), `Invitation re-sent to ${u.email}.`)} />}
                          <IconButton label={u.isActive ? `Deactivate ${u.name}` : `Reactivate ${u.name}`} icon={Power} busy={busyId === u.id} danger={u.isActive}
                            onClick={() => act(u, () => api(`/users/${u.id}/status`, { method: "PATCH", json: { isActive: !u.isActive } }), u.isActive ? `${u.name} was deactivated and signed out.` : `${u.name} was reactivated.`)} />
                          <IconButton label={`Delete ${u.name}`} icon={Trash2} danger onClick={() => setDeleting(u)} />
                        </>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {list.data && (
        <div className="flex items-center justify-between font-mono text-xs text-text-muted">
          <span>{list.data.total} user{list.data.total === 1 ? "" : "s"}</span>
          {pages > 1 && <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</Button>
            <span>{page} / {pages}</span>
            <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>}
        </div>
      )}

      <CreateUserDialog open={creating} onClose={() => setCreating(false)} onDone={done} />
      <EditUserDialog user={editing} onClose={() => setEditing(null)} onDone={done} />
      <DeleteUserDialog user={deleting} onClose={() => setDeleting(null)} onDone={done} />
      <UserDetailDialog userId={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
