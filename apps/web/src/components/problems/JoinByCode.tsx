import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound } from "lucide-react";
import { api, errorCode } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

/** Join an open test with the code the teacher shared. The server decides if the code is valid and the test open. */
export function JoinByCode() {
  const navigate = useNavigate();
  const toast = useToast();
  const [code, setCode] = useState(""); const [password, setPassword] = useState("");
  const [needPw, setNeedPw] = useState(false); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null); setBusy(true);
    try {
      const r = await api<{ testId: string }>("/student/tests/join-by-code", { method: "POST", json: { accessCode: code, ...(password ? { password } : {}) } });
      toast("Joined the test."); navigate(`/student/tests/${r.testId}`);
    } catch (err) {
      if (errorCode(err) === "INVALID_TEST_PASSWORD") setNeedPw(true);
      setError((err as Error).message);
    } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="rounded-2xl border border-ink-line bg-ink-surface/60 p-4" aria-label="Join a test with a code">
      <p className="flex items-center gap-2 text-sm font-medium"><KeyRound className="h-4 w-4 text-violet" aria-hidden />Have an access code?</p>
      <div className="mt-3 flex gap-2">
        <Input aria-label="Access code" className="h-10 font-mono uppercase tracking-widest" maxLength={12} placeholder="ABCD2345" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <Button type="submit" size="sm" className="h-10" loading={busy} disabled={code.trim().length < 4}>Join</Button>
      </div>
      {needPw && <Input aria-label="Test password" type="password" className="mt-2 h-10" placeholder="Test password" value={password} onChange={(e) => setPassword(e.target.value)} />}
      {error && <p role="alert" className="mt-2 text-xs text-bad">{error}</p>}
    </form>
  );
}
