import { useState, type FormEvent } from "react";
import { KeyRound, MonitorSmartphone, ShieldCheck, UserRound } from "lucide-react";
import type { AccountProfile } from "@vn/shared";
import { useApi } from "@/hooks/useApi";
import { useAuth } from "@/lib/auth";
import { api, fieldErrors } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput, PasswordStrength } from "@/components/ui/password-input";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { initials } from "@/components/layout/UserMenu";

function Panel({ icon: Icon, title, children }: { icon: typeof UserRound; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-ink-line bg-ink-surface/60 p-6" aria-label={title}>
      <h2 className="mb-5 flex items-center gap-2 font-medium"><Icon className="h-4 w-4 text-violet" aria-hidden />{title}</h2>
      {children}
    </section>
  );
}

/** Shared by all three roles; rendered inside each role's own layout. */
export function AccountPage() {
  const { refresh } = useAuth();
  const { data, error, loading, reload } = useApi<{ account: AccountProfile; activeSessions: number }>("/account");
  const [profile, setProfile] = useState<{ name: string; bio: string } | null>(null);
  const [profileMsg, setProfileMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [pwMsg, setPwMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (loading && !data) return <LoadingState />;
  if (error || !data) return <ErrorState message={error ?? "Could not load your account"} onRetry={reload} />;
  const a = data.account;
  const p = profile ?? { name: a.name, bio: a.bio ?? "" };

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setBusy("profile"); setProfileMsg(null); setProfileErrors({});
    try {
      await api("/account", { method: "PATCH", json: { name: p.name, bio: p.bio } });
      setProfileMsg({ tone: "success", text: "Profile saved." });
      setProfile(null); reload(); void refresh();
    } catch (err) {
      setProfileErrors(fieldErrors(err));
      setProfileMsg({ tone: "error", text: (err as Error).message });
    } finally { setBusy(null); }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    if (pw.newPassword !== pw.confirmPassword) return setPwErrors({ confirmPassword: "Passwords do not match" });
    setBusy("pw"); setPwMsg(null); setPwErrors({});
    try {
      const r = await api<{ message: string }>("/account/password", { method: "POST", json: pw });
      setPwMsg({ tone: "success", text: r.message });
      setPw({ currentPassword: "", newPassword: "", confirmPassword: "" });
      reload();
    } catch (err) {
      setPwErrors(fieldErrors(err));
      setPwMsg({ tone: "error", text: (err as Error).message });
    } finally { setBusy(null); }
  }

  async function signOutOthers() {
    setBusy("sessions");
    try { await api("/account/sessions/revoke-others", { method: "POST" }); reload(); } finally { setBusy(null); }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-center gap-5">
        <div className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-violet to-violet-deep font-display text-xl font-semibold" aria-hidden>{initials(a.name)}</div>
        <div className="min-w-0 flex-1">
          <p className="label">Your account</p>
          <h1 className="truncate text-2xl font-semibold">{a.name}</h1>
          <p className="truncate text-sm text-text-muted">{a.email}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={a.role === "ADMIN" ? "ok" : "violet"}>{a.role}</Badge>
          <Badge tone={a.isActive ? "ok" : "bad"}>{a.isActive ? "active" : "inactive"}</Badge>
          <Badge tone={a.emailVerified ? "ok" : "warn"}>{a.emailVerified ? "email verified" : "unverified"}</Badge>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel icon={UserRound} title="Profile">
          <form onSubmit={saveProfile} noValidate className="space-y-4">
            {profileMsg && <Notice tone={profileMsg.tone}>{profileMsg.text}</Notice>}
            <Field label="Full name" error={profileErrors.name}>{(id) => <Input id={id} value={p.name} invalid={!!profileErrors.name} onChange={(e) => setProfile({ ...p, name: e.target.value })} />}</Field>
            <Field label="About you" error={profileErrors.bio} hint={`${p.bio.length}/500`}>{(id) => (
              <textarea id={id} rows={3} maxLength={500} value={p.bio} onChange={(e) => setProfile({ ...p, bio: e.target.value })}
                className="w-full rounded-lg border border-ink-line bg-ink/60 px-3.5 py-2.5 text-sm focus:border-violet focus:outline-none focus:ring-2 focus:ring-violet/30" />
            )}</Field>
            <p className="text-xs text-text-muted">Your email and role are managed by an administrator.</p>
            <Button type="submit" loading={busy === "profile"} disabled={p.name === a.name && p.bio === (a.bio ?? "")}>Save profile</Button>
          </form>
        </Panel>

        <Panel icon={KeyRound} title="Change password">
          <form onSubmit={changePassword} noValidate className="space-y-4">
            {pwMsg && <Notice tone={pwMsg.tone}>{pwMsg.text}</Notice>}
            <Field label="Current password" error={pwErrors.currentPassword}>{(id) => <PasswordInput id={id} autoComplete="current-password" value={pw.currentPassword} invalid={!!pwErrors.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />}</Field>
            <Field label="New password" error={pwErrors.newPassword} hint={a.role === "ADMIN" ? "12+ characters with upper, lower, number and symbol." : "8+ characters with a letter and a number."}>{(id) => <><PasswordInput id={id} autoComplete="new-password" value={pw.newPassword} invalid={!!pwErrors.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /><PasswordStrength value={pw.newPassword} strong={a.role === "ADMIN"} /></>}</Field>
            <Field label="Confirm new password" error={pwErrors.confirmPassword}>{(id) => <PasswordInput id={id} autoComplete="new-password" value={pw.confirmPassword} invalid={!!pwErrors.confirmPassword} onChange={(e) => setPw({ ...pw, confirmPassword: e.target.value })} />}</Field>
            <Button type="submit" loading={busy === "pw"} disabled={!pw.currentPassword || !pw.newPassword}>Change password</Button>
          </form>
        </Panel>
      </div>

      <Panel icon={ShieldCheck} title="Security & status">
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div><dt className="text-text-muted">Member since</dt><dd className="mt-1 font-mono">{new Date(a.createdAt).toLocaleDateString()}</dd></div>
          <div><dt className="text-text-muted">Last sign-in</dt><dd className="mt-1 font-mono">{a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : "—"}</dd></div>
          <div><dt className="text-text-muted">Signed-in devices</dt><dd className="mt-1 flex items-center gap-2 font-mono"><MonitorSmartphone className="h-4 w-4 text-violet" aria-hidden />{data.activeSessions}</dd></div>
        </dl>
        {data.activeSessions > 1 && <Button variant="secondary" size="sm" className="mt-5" loading={busy === "sessions"} onClick={signOutOthers}>Sign out other devices</Button>}
      </Panel>
    </div>
  );
}
