import { useEffect, useState, type FormEvent } from "react";
import { adminCreateUserSchema, MANAGEABLE_ROLES, type ManageableRole } from "@vn/shared";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { LoadingState } from "@/components/ui/states";
import { useApi } from "@/hooks/useApi";
import { api, fieldErrors } from "@/lib/api";
import { validate } from "@/lib/forms";
import type { AdminUser, UserDetail } from "./types";

const roleLabel = (r: string) => (r === "TEACHER" ? "Teacher" : r === "STUDENT" ? "Student" : "Admin");

export function CreateUserDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const [form, setForm] = useState<{ name: string; email: string; role: ManageableRole }>({ name: "", email: "", role: "TEACHER" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setForm({ name: "", email: "", role: "TEACHER" }); setErrors({}); setError(null); } }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const v = validate<typeof form>(adminCreateUserSchema, form);
    if (!v.ok) return setErrors(v.errors);
    setBusy(true); setErrors({}); setError(null);
    try {
      await api("/users", { method: "POST", json: v.data });
      onDone(`Invitation sent to ${v.data.email}.`);
      onClose();
    } catch (err) { setErrors(fieldErrors(err)); setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Create user" description="The user gets an email invitation to set their own password. No password is created or sent by you.">
      <form onSubmit={submit} noValidate className="space-y-4">
        {error && <Notice tone="error">{error}</Notice>}
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Role</legend>
          <div className="grid grid-cols-2 gap-2" role="radiogroup">
            {MANAGEABLE_ROLES.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={form.role === r} onClick={() => setForm({ ...form, role: r })}
                className={`rounded-lg border px-3 py-2 text-sm transition-colors ${form.role === r ? "border-violet bg-violet/15 text-violet-lav" : "border-ink-line text-text-muted hover:border-violet/50"}`}>{roleLabel(r)}</button>
            ))}
          </div>
        </fieldset>
        <Field label="Full name" error={errors.name}>{(id) => <Input id={id} value={form.name} invalid={!!errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
        <Field label="Email" error={errors.email}>{(id) => <Input id={id} type="email" value={form.email} invalid={!!errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}</Field>
        <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Send invitation</Button></div>
      </form>
    </Dialog>
  );
}

export function EditUserDialog({ user, onClose, onDone }: { user: AdminUser | null; onClose: () => void; onDone: (msg: string) => void }) {
  const [form, setForm] = useState({ name: "", role: "STUDENT" as ManageableRole });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (user) { setForm({ name: user.name, role: user.role as ManageableRole }); setErrors({}); setError(null); } }, [user]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    const body: Record<string, string> = {};
    if (form.name !== user.name) body.name = form.name;
    if (form.role !== user.role) body.role = form.role;
    if (!Object.keys(body).length) return onClose();
    setBusy(true); setError(null); setErrors({});
    try {
      await api(`/users/${user.id}`, { method: "PATCH", json: body });
      onDone(body.role ? `${form.name} is now a ${roleLabel(form.role).toLowerCase()}. Their sessions were ended.` : "User updated.");
      onClose();
    } catch (err) { setErrors(fieldErrors(err)); setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <Dialog open={!!user} onClose={onClose} title="Edit user" description={user?.email}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Full name" error={errors.name}>{(id) => <Input id={id} value={form.name} invalid={!!errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
        <Field label="Role" error={errors.role}>{(id) => (
          <select id={id} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as ManageableRole })} className="h-11 w-full rounded-lg border border-ink-line bg-ink/60 px-3 text-sm">
            {MANAGEABLE_ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
          </select>
        )}</Field>
        {user && form.role !== user.role && <Notice tone="warn">Changing the role signs the user out everywhere so their new permissions apply immediately.</Notice>}
        <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Save changes</Button></div>
      </form>
    </Dialog>
  );
}

export function DeleteUserDialog({ user, onClose, onDone }: { user: AdminUser | null; onClose: () => void; onDone: (msg: string) => void }) {
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setConfirm(""); setError(null); }, [user]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setBusy(true); setError(null);
    try {
      await api(`/users/${user.id}`, { method: "DELETE", json: { confirmEmail: confirm } });
      onDone(`${user.name}'s account was deleted.`);
      onClose();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <Dialog open={!!user} onClose={onClose} tone="danger" title="Delete account?"
      description={<>This removes <span className="text-text">{user?.name}</span>'s personal data, signs them out and blocks access. Audit history and academic records are kept, linked to an anonymous placeholder. This cannot be undone.</>}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice tone="error">{error}</Notice>}
        <Field label={`Type ${user?.email ?? ""} to confirm`}>{(id) => <Input id={id} autoComplete="off" className="font-mono" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}</Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" loading={busy} disabled={confirm.trim().toLowerCase() !== user?.email}>Delete account</Button></div>
      </form>
    </Dialog>
  );
}

export function UserDetailDialog({ userId, onClose }: { userId: string | null; onClose: () => void }) {
  const { data, loading, error } = useApi<UserDetail>(userId ? `/users/${userId}` : null);
  const u = data?.user;
  return (
    <Dialog open={!!userId} onClose={onClose} title={u?.name ?? "User details"} description={u?.email} className="max-w-lg">
      {loading || !u ? (error ? <Notice tone="error">{error}</Notice> : <LoadingState />) : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><Badge>{u.role}</Badge><Badge tone={u.status === "active" ? "ok" : u.status === "pending" ? "warn" : "bad"}>{u.status}</Badge><Badge tone={u.emailVerified ? "ok" : "muted"}>{u.emailVerified ? "verified" : "unverified"}</Badge></div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-text-muted">Registered</dt><dd className="font-mono">{new Date(u.createdAt).toLocaleString()}</dd></div>
            <div><dt className="text-text-muted">Last login</dt><dd className="font-mono">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "never"}</dd></div>
            <div><dt className="text-text-muted">Active sessions</dt><dd className="font-mono">{u.activeSessions}</dd></div>
            <div><dt className="text-text-muted">Bio</dt><dd className="truncate">{u.bio ?? "—"}</dd></div>
          </dl>
          <div>
            <p className="label mb-2">History</p>
            <ul className="max-h-56 divide-y divide-ink-line overflow-y-auto rounded-lg border border-ink-line font-mono text-xs">
              {data!.history.length === 0 && <li className="px-3 py-2 text-text-muted">No events</li>}
              {data!.history.map((h) => <li key={h.id} className="flex justify-between gap-3 px-3 py-2"><span className="text-violet-lav">{h.action}</span><span className="text-text-muted">{new Date(h.createdAt).toLocaleString()}</span></li>)}
            </ul>
          </div>
        </div>
      )}
    </Dialog>
  );
}
