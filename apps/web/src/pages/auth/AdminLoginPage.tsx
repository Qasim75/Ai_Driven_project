import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { LoginForm } from "@/components/auth/LoginForm";

/** Deliberately different from the student/teacher login: a restricted console, no "remember me". */
export function AdminLoginPage() {
  return (
    <main className="relative grid min-h-screen place-items-center bg-[#0B0716] px-5">
      <div className="absolute inset-0 bg-grid opacity-50" aria-hidden />
      <div className="relative w-full max-w-md">
        <div className="mb-6 flex items-center justify-between"><Logo suffix="control" /><span className="label">restricted</span></div>
        <div className="rounded-2xl border border-ink-line bg-ink-surface/90 shadow-2xl">
          <div className="flex items-center gap-2 border-b border-ink-line px-5 py-3 font-mono text-xs text-text-muted">
            <ShieldCheck className="h-4 w-4 text-violet" aria-hidden /> admin@violet-nexus:~$ authenticate
          </div>
          <div className="space-y-5 p-6">
            <h1 className="text-2xl font-semibold">Administrator sign in</h1>
            <LoginForm portal="admin" submitLabel="Authenticate" mono showRemember={false} />
            <p className="text-center text-xs text-text-muted">Attempts are logged. Accounts lock after repeated failures. Not an admin? <Link to="/login" className="text-violet-lav hover:underline">User sign in</Link></p>
          </div>
        </div>
      </div>
    </main>
  );
}
