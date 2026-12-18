import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { forgotPasswordSchema } from "@vn/shared";
import { AuthShell, FormError } from "@/components/layout/AuthShell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { validate } from "@/lib/forms";
import { api } from "@/lib/api";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [formError, setFormError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const v = validate<{ email: string }>(forgotPasswordSchema, { email });
    if (!v.ok) return setError(v.errors.email);
    setError(undefined); setFormError(null); setBusy(true);
    try {
      const r = await api<{ message: string }>("/auth/forgot-password", { method: "POST", json: v.data });
      setMessage(r.message);
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Reset your password" subtitle="Enter the email you use to sign in. We'll send a single-use reset link."
      footer={<Link to="/login" className="text-violet-lav hover:underline">Back to sign in</Link>}>
      {message ? (
        <Notice tone="success">{message} The link expires in 30 minutes.</Notice>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          <FormError message={formError} />
          <Field label="Email" error={error}>{(id) => <Input id={id} type="email" autoComplete="email" value={email} invalid={!!error} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Button type="submit" className="w-full" size="lg" loading={busy}>Send reset link</Button>
        </form>
      )}
    </AuthShell>
  );
}
