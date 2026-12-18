import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { RoleName } from "@vn/shared";
import { AuthShell, FormError } from "@/components/layout/AuthShell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { PasswordInput, PasswordStrength } from "@/components/ui/password-input";
import { LoadingState } from "@/components/ui/states";
import { Notice } from "@/components/ui/notice";
import { useHashToken } from "@/hooks/useHashToken";
import { api, fieldErrors } from "@/lib/api";

type Invitation = { name: string; email: string; role: RoleName };

/** Invitation acceptance for admin-created teachers and (CSV-)imported students. Styled per invited role. */
export function AcceptInvitePage() {
  const token = useHashToken();
  const [invite, setInvite] = useState<Invitation | null>(null);
  const [loadError, setLoadError] = useState<string | null>(token ? null : "This page needs the invitation link from your email.");
  const [form, setForm] = useState({ password: "", confirmPassword: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (!token || ran.current) return;
    ran.current = true;
    api<{ invitation: Invitation }>("/auth/invitations/inspect", { method: "POST", json: { token } })
      .then((r) => setInvite(r.invitation))
      .catch((e: Error) => setLoadError(e.message));
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (form.password !== form.confirmPassword) return setErrors({ confirmPassword: "Passwords do not match" });
    setErrors({}); setFormError(null); setBusy(true);
    try {
      await api("/auth/invitations/accept", { method: "POST", json: { token, ...form } });
      setDone(true);
    } catch (err) {
      setErrors(fieldErrors(err));
      setFormError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const teacher = invite?.role === "TEACHER";
  const loginPath = teacher ? "/teacher/login" : "/login";

  if (loadError) {
    return <AuthShell title="Invitation unavailable" subtitle=""><Notice tone="error">{loadError} Ask your administrator to send a new invitation.</Notice></AuthShell>;
  }
  if (!invite) return <AuthShell title="Opening invitation…" subtitle=""><LoadingState /></AuthShell>;

  return (
    <AuthShell variant={teacher ? "teacher" : "student"} title={done ? "You're all set" : `Welcome, ${invite.name.split(" ")[0]}`}
      subtitle={done ? "Your account is active." : <>You've been invited as a <span className="font-medium text-violet-lav">{teacher ? "teacher" : "student"}</span> with <span className="font-medium text-text">{invite.email}</span>. Create a password to activate it.</>}>
      {done ? (
        <Link to={loginPath} className={buttonVariants({ className: "w-full", size: "lg" })}>{teacher ? "Open the teacher studio" : "Sign in"}</Link>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          <FormError message={formError} />
          <Field label="Create password" error={errors.password} hint="At least 8 characters, with a letter and a number.">{(id) => <><PasswordInput id={id} autoComplete="new-password" value={form.password} invalid={!!errors.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><PasswordStrength value={form.password} /></>}</Field>
          <Field label="Confirm password" error={errors.confirmPassword}>{(id) => <PasswordInput id={id} autoComplete="new-password" value={form.confirmPassword} invalid={!!errors.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} />}</Field>
          <Button type="submit" className="w-full" size="lg" loading={busy}>Activate account</Button>
        </form>
      )}
    </AuthShell>
  );
}
