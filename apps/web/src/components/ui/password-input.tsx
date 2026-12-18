import { forwardRef, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "./input";
import { cn } from "@/lib/cn";

type Props = InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean };

/** Password field with a show/hide toggle. The toggle is a real button with an accessible label. */
export const PasswordInput = forwardRef<HTMLInputElement, Props>(({ className, ...props }, ref) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input ref={ref} type={visible ? "text" : "password"} className={cn("pr-11", className)} {...props} />
      <button type="button" onClick={() => setVisible((v) => !v)} aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible}
        className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-text-muted transition-colors hover:bg-ink-raised hover:text-text">
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
});
PasswordInput.displayName = "PasswordInput";

/** Rough strength feedback for the user. The real rules are enforced by the zod schema and the API. */
export function PasswordStrength({ value, strong }: { value: string; strong?: boolean }) {
  const checks = strong
    ? [value.length >= 12, /[a-z]/.test(value), /[A-Z]/.test(value), /\d/.test(value), /[^A-Za-z0-9]/.test(value)]
    : [value.length >= 8, /[A-Za-z]/.test(value), /\d/.test(value), value.length >= 12, /[^A-Za-z0-9]/.test(value)];
  const score = checks.filter(Boolean).length;
  const label = ["Too weak", "Weak", "Fair", "Good", "Strong", "Excellent"][score];
  const color = score <= 2 ? "bg-bad" : score === 3 ? "bg-warn" : "bg-ok";
  if (!value) return null;
  return (
    <div className="mt-2 flex items-center gap-2" aria-live="polite">
      <div className="flex flex-1 gap-1">{checks.map((_, i) => <span key={i} className={cn("h-1 flex-1 rounded-full transition-colors", i < score ? color : "bg-ink-raised")} />)}</div>
      <span className="font-mono text-[11px] text-text-muted">{label}</span>
    </div>
  );
}
