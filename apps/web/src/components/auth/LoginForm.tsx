import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { loginSchema, ROLE_HOME } from "@vn/shared";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { FormError } from "@/components/layout/AuthShell";
import { Notice } from "@/components/ui/notice";
import { useAuth } from "@/lib/auth";
import { validate } from "@/lib/forms";
import { api, errorCode } from "@/lib/api";
import { cn } from "@/lib/cn";

/** Shared by the main, teacher and admin login pages; each page wraps it in its own visual shell. */
export function LoginForm({ portal, submitLabel = "Sign in", mono, showRemember = true, forgotLink = true }: {
  portal: "user" | "teacher" | "admin"; submitLabel?: string; mono?: boolean; showRemember?: boolean; forgotLink?: boolean;
}) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [form, setForm] = useState({ email: "", password: "", remember: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<{ message: string; code?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setResent(false);
    const v = validate<{ email: string }>(loginSchema, { ...form, portal });
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    try {
      const user = await login({ email: v.data.email, password: form.password, remember: form.remember, portal });
      const home = ROLE_HOME[user.role];
      navigate(from && from.startsWith(home) ? from : home, { replace: true });
    } catch (err) {
      setFormError({ message: (err as Error).message, code: errorCode(err) });
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    await api("/auth/resend-verification", { method: "POST", json: { email: form.email } }).catch(() => undefined);
    setResent(true);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <FormError message={formError?.message ?? null}
        action={formError?.code === "EMAIL_NOT_VERIFIED" && !resent ? <button type="button" onClick={resend} className="text-sm font-medium text-violet-lav underline-offset-2 hover:underline">Resend verification email</button> : undefined} />
      {resent && <Notice tone="success">If your account still needs verification, a new link is on its way.</Notice>}
      <Field label="Email" error={errors.email}>{(id) => (
        <Input id={id} type="email" autoComplete="username" className={cn(mono && "font-mono")} value={form.email} invalid={!!errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      )}</Field>
      <Field label="Password" error={errors.password}>{(id) => (
        <PasswordInput id={id} autoComplete="current-password" className={cn(mono && "font-mono")} value={form.password} invalid={!!errors.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
      )}</Field>
      <div className="flex items-center justify-between gap-4">
        {showRemember ? (
          <label className="flex cursor-pointer items-center gap-2 text-sm text-text-muted">
            <input type="checkbox" checked={form.remember} onChange={(e) => setForm({ ...form, remember: e.target.checked })} className="h-4 w-4 rounded border-ink-line bg-ink accent-violet" />
            Keep me signed in
          </label>
        ) : <span />}
        {forgotLink && <Link to="/forgot-password" className="text-sm text-text-muted hover:text-violet-lav">Forgot password?</Link>}
      </div>
      <Button type="submit" className="w-full" size="lg" loading={busy}>{busy ? "Signing in…" : submitLabel}</Button>
    </form>
  );
}
