import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { MailCheck } from "lucide-react";
import { registerSchema, type RegisterInput } from "@vn/shared";
import { AuthShell, FormError } from "@/components/layout/AuthShell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput, PasswordStrength } from "@/components/ui/password-input";
import { Notice } from "@/components/ui/notice";
import { validate } from "@/lib/forms";
import { api, fieldErrors } from "@/lib/api";

/** Public sign-up is for students. Teachers are invited by an administrator. */
export function RegisterPage() {
  const [form, setForm] = useState<RegisterInput>({ name: "", email: "", password: "", confirmPassword: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const v = validate<RegisterInput>(registerSchema, form);
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    try {
      const r = await api<{ email: string }>("/auth/register", { method: "POST", json: v.data });
      setSentTo(r.email);
    } catch (err) {
      setErrors(fieldErrors(err));
      setFormError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <AuthShell title="Check your inbox" subtitle={<>We sent a verification link to <span className="font-medium text-text">{sentTo}</span>.</>}
        footer={<Link to="/login" className="text-violet-lav hover:underline">Go to sign in</Link>}>
        <div className="space-y-4">
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-violet/15 text-violet-lav"><MailCheck className="h-7 w-7" aria-hidden /></div>
          <p className="text-sm text-text-muted">Open the link to activate your account. It expires in 24 hours. Didn't get it? Check spam, or send it again.</p>
          {resent ? <Notice tone="success">A new link is on its way. The previous one no longer works.</Notice> : (
            <Button variant="secondary" onClick={async () => { await api("/auth/resend-verification", { method: "POST", json: { email: sentTo } }).catch(() => undefined); setResent(true); }}>
              Resend verification email
            </Button>
          )}
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Join the arena" subtitle="Create your student account. It takes under a minute."
      footer={<div className="space-y-2"><p>Already have an account? <Link to="/login" className="text-violet-lav hover:underline">Sign in</Link></p><p className="text-xs">Teachers receive an invitation from their administrator.</p></div>}>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <FormError message={formError} />
        <Field label="Full name" error={errors.name}>{(id) => <Input id={id} autoComplete="name" value={form.name} invalid={!!errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
        <Field label="Email" error={errors.email}>{(id) => <Input id={id} type="email" autoComplete="email" value={form.email} invalid={!!errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}</Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters, with a letter and a number.">{(id) => (
          <><PasswordInput id={id} autoComplete="new-password" value={form.password} invalid={!!errors.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><PasswordStrength value={form.password} /></>
        )}</Field>
        <Field label="Confirm password" error={errors.confirmPassword}>{(id) => <PasswordInput id={id} autoComplete="new-password" value={form.confirmPassword} invalid={!!errors.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} />}</Field>
        <Button type="submit" className="w-full" size="lg" loading={busy}>{busy ? "Creating account…" : "Create account"}</Button>
      </form>
    </AuthShell>
  );
}
