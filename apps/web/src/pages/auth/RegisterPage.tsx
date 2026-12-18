import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GraduationCap, Presentation } from "lucide-react";
import { registerSchema, ROLE_HOME, type RegisterInput } from "@vn/shared";
import { AuthShell, FormError } from "@/components/layout/AuthShell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";
import { validate } from "@/lib/forms";
import { fieldErrors } from "@/lib/api";
import { cn } from "@/lib/cn";

const ROLE_OPTIONS = [
  { value: "STUDENT", label: "Student", desc: "Solve problems and take tests", icon: GraduationCap },
  { value: "TEACHER", label: "Teacher", desc: "Create problems and judge work", icon: Presentation },
] as const;

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState<RegisterInput>({ name: "", email: "", password: "", role: "STUDENT" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const v = validate<RegisterInput>(registerSchema, form);
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    try {
      const user = await register(v.data);
      navigate(ROLE_HOME[user.role], { replace: true });
    } catch (err) {
      setErrors(fieldErrors(err));
      setFormError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Join the arena" subtitle="Create your account. It takes under a minute."
      footer={<>Already have an account? <Link to="/login" className="text-violet-lav hover:underline">Sign in</Link></>}>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <FormError message={formError} />
        <fieldset>
          <legend className="mb-2 text-sm font-medium">I am a</legend>
          <div className="grid grid-cols-2 gap-3" role="radiogroup">
            {ROLE_OPTIONS.map(({ value, label, desc, icon: Icon }) => {
              const active = form.role === value;
              return (
                <button type="button" key={value} role="radio" aria-checked={active} onClick={() => setForm({ ...form, role: value })}
                  className={cn("rounded-xl border p-3 text-left transition-all", active ? "border-violet bg-violet/10 shadow-glow" : "border-ink-line hover:border-violet/50")}>
                  <Icon className={cn("h-5 w-5", active ? "text-violet-lav" : "text-text-muted")} aria-hidden />
                  <p className="mt-2 text-sm font-medium">{label}</p>
                  <p className="text-xs text-text-muted">{desc}</p>
                </button>
              );
            })}
          </div>
        </fieldset>
        <Field label="Full name" error={errors.name}>{(id) => <Input id={id} autoComplete="name" value={form.name} invalid={!!errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
        <Field label="Email" error={errors.email}>{(id) => <Input id={id} type="email" autoComplete="email" value={form.email} invalid={!!errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}</Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters, with a letter and a number.">{(id) => <Input id={id} type="password" autoComplete="new-password" value={form.password} invalid={!!errors.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}</Field>
        <Button type="submit" className="w-full" size="lg" loading={busy}>Create account</Button>
      </form>
    </AuthShell>
  );
}
