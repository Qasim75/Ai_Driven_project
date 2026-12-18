import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AuthShell, FormError } from "@/components/layout/AuthShell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { PasswordInput, PasswordStrength } from "@/components/ui/password-input";
import { Notice } from "@/components/ui/notice";
import { useHashToken } from "@/hooks/useHashToken";
import { api, errorCode, fieldErrors } from "@/lib/api";

export function ResetPasswordPage() {
  const token = useHashToken();
  const [form, setForm] = useState({ password: "", confirmPassword: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<{ message: string; code?: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (form.password !== form.confirmPassword) return setErrors({ confirmPassword: "Passwords do not match" });
    if (!form.password) return setErrors({ password: "Enter a new password" });
    setErrors({}); setFormError(null); setBusy(true);
    try {
      const r = await api<{ message: string }>("/auth/reset-password", { method: "POST", json: { token, ...form } });
      setDone(r.message);
    } catch (err) {
      setErrors(fieldErrors(err));
      setFormError({ message: (err as Error).message, code: errorCode(err) });
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthShell title="Link incomplete" subtitle="This page needs the reset link from your email.">
        <Notice tone="warn" action={<Link to="/forgot-password" className="text-violet-lav hover:underline">Request a new link</Link>}>Open the most recent reset email and click its button.</Notice>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Choose a new password" subtitle="After this, every device signed in to your account will be signed out.">
      {done ? (
        <div className="space-y-5"><Notice tone="success">{done}</Notice><Link to="/login" className={buttonVariants({ className: "w-full" })}>Sign in</Link></div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          <FormError message={formError?.message ?? null} action={formError?.code === "INVALID_TOKEN" ? <Link to="/forgot-password" className="text-violet-lav hover:underline">Request a new link</Link> : undefined} />
          <Field label="New password" error={errors.password}>{(id) => <><PasswordInput id={id} autoComplete="new-password" value={form.password} invalid={!!errors.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><PasswordStrength value={form.password} /></>}</Field>
          <Field label="Confirm new password" error={errors.confirmPassword}>{(id) => <PasswordInput id={id} autoComplete="new-password" value={form.confirmPassword} invalid={!!errors.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} />}</Field>
          <Button type="submit" className="w-full" size="lg" loading={busy}>Update password</Button>
        </form>
      )}
    </AuthShell>
  );
}
