import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { loginSchema, type LoginInput } from "@vn/shared";
import { FormError } from "@/components/layout/AuthShell";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";
import { validate } from "@/lib/forms";

/** Deliberately different from the student/teacher login: a restricted console. */
export function AdminLoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const v = validate<LoginInput>(loginSchema, form);
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    try {
      await login({ ...v.data, portal: "admin" });
      navigate("/admin", { replace: true });
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative grid min-h-screen place-items-center bg-[#0B0716] px-5">
      <div className="absolute inset-0 bg-grid opacity-50" aria-hidden />
      <div className="relative w-full max-w-md">
        <div className="mb-6 flex items-center justify-between"><Logo suffix="control" /><span className="label">restricted</span></div>
        <div className="rounded-2xl border border-ink-line bg-ink-surface/90 shadow-2xl">
          <div className="flex items-center gap-2 border-b border-ink-line px-5 py-3 font-mono text-xs text-text-muted">
            <ShieldCheck className="h-4 w-4 text-violet" aria-hidden /> admin@violet-nexus:~$ authenticate
          </div>
          <form onSubmit={onSubmit} noValidate className="space-y-5 p-6">
            <h1 className="text-2xl font-semibold">Administrator sign in</h1>
            <FormError message={formError} />
            <Field label="Admin email" error={errors.email}>{(id) => <Input id={id} type="email" autoComplete="username" className="font-mono" value={form.email} invalid={!!errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}</Field>
            <Field label="Password" error={errors.password}>{(id) => <Input id={id} type="password" autoComplete="current-password" className="font-mono" value={form.password} invalid={!!errors.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}</Field>
            <Button type="submit" className="w-full" loading={busy}>Authenticate</Button>
            <p className="text-center text-xs text-text-muted">Access is logged. Not an admin? <Link to="/login" className="text-violet-lav hover:underline">User sign in</Link></p>
          </form>
        </div>
      </div>
    </main>
  );
}
