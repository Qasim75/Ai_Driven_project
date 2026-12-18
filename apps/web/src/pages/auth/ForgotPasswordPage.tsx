import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Info } from "lucide-react";
import { forgotPasswordSchema } from "@vn/shared";
import { AuthShell } from "@/components/layout/AuthShell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { validate } from "@/lib/forms";

/**
 * UI ready; the reset-email endpoint is built in Module 2 (email + Mailpit).
 * Until then this page validates input and says honestly that reset is not live.
 */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [submitted, setSubmitted] = useState(false);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const v = validate(forgotPasswordSchema, { email });
    if (!v.ok) return setError(v.errors.email);
    setError(undefined);
    setSubmitted(true);
  }

  return (
    <AuthShell title="Reset your password" subtitle="Enter the email you registered with."
      footer={<Link to="/login" className="text-violet-lav hover:underline">Back to sign in</Link>}>
      {submitted ? (
        <div role="status" className="flex gap-3 rounded-xl border border-warn/30 bg-warn/10 p-4 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
          <p>Password reset emails are not enabled yet. They arrive in Module 2. For now, ask an administrator for help.</p>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          <Field label="Email" error={error}>{(id) => <Input id={id} type="email" autoComplete="email" value={email} invalid={!!error} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Button type="submit" className="w-full" size="lg">Send reset link</Button>
        </form>
      )}
    </AuthShell>
  );
}
