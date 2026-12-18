import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, XCircle } from "lucide-react";
import { AuthShell } from "@/components/layout/AuthShell";
import { buttonVariants, Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/states";
import { Notice } from "@/components/ui/notice";
import { useHashToken } from "@/hooks/useHashToken";
import { api } from "@/lib/api";

export function VerifyEmailPage() {
  const token = useHashToken();
  const [state, setState] = useState<"working" | "ok" | "failed">(token ? "working" : "failed");
  const [message, setMessage] = useState(token ? "" : "This page needs the verification link from your email.");
  const [email, setEmail] = useState("");
  const [resent, setResent] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (!token || ran.current) return; // StrictMode runs effects twice; the token is single-use.
    ran.current = true;
    api<{ message: string }>("/auth/verify-email", { method: "POST", json: { token } })
      .then((r) => { setState("ok"); setMessage(r.message); })
      .catch((e: Error) => { setState("failed"); setMessage(e.message); });
  }, [token]);

  return (
    <AuthShell title={state === "ok" ? "Email verified" : state === "failed" ? "Verification failed" : "Verifying…"} subtitle={state === "working" ? "One moment." : ""}>
      {state === "working" && <LoadingState label="Checking your link…" />}
      {state === "ok" && (
        <div className="space-y-6">
          <div className="flex items-center gap-3 text-ok"><CheckCircle2 className="h-8 w-8" aria-hidden /><p className="text-text">{message}</p></div>
          <Link to="/login" className={buttonVariants({ className: "w-full", size: "lg" })}>Sign in</Link>
        </div>
      )}
      {state === "failed" && (
        <div className="space-y-5">
          <div className="flex items-start gap-3"><XCircle className="h-6 w-6 shrink-0 text-bad" aria-hidden /><p className="text-sm">{message}</p></div>
          {resent ? <Notice tone="success">If that account still needs verification, a new link is on its way.</Notice> : (
            <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); await api("/auth/resend-verification", { method: "POST", json: { email } }).catch(() => undefined); setResent(true); }}>
              <Field label="Send a new link to">{(id) => <Input id={id} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />}</Field>
              <Button type="submit" variant="secondary" className="w-full">Resend verification email</Button>
            </form>
          )}
        </div>
      )}
    </AuthShell>
  );
}
