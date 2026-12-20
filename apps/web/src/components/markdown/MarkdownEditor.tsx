import { useRef, useState } from "react";
import { Bold, Code2, Columns2, Eye, Heading2, Italic, List, Pencil, Sigma, Table } from "lucide-react";
import { Markdown } from "./Markdown";
import { cn } from "@/lib/cn";

type Mode = "write" | "preview" | "split";
const SNIPPETS: { label: string; icon: typeof Bold; wrap?: [string, string]; insert?: string }[] = [
  { label: "Heading", icon: Heading2, insert: "\n## Heading\n" },
  { label: "Bold", icon: Bold, wrap: ["**", "**"] },
  { label: "Italic", icon: Italic, wrap: ["_", "_"] },
  { label: "Inline code", icon: Code2, wrap: ["`", "`"] },
  { label: "List", icon: List, insert: "\n- item\n- item\n" },
  { label: "Table", icon: Table, insert: "\n| Input | Output |\n|---|---|\n| 1 2 | 3 |\n" },
  { label: "Math", icon: Sigma, wrap: ["$", "$"] },
];

/** Markdown textarea with a formatting toolbar and write / split / preview modes. */
export function MarkdownEditor({ id, value, onChange, rows = 14, placeholder, invalid, readOnly }: { id?: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; invalid?: boolean; readOnly?: boolean }) {
  const [mode, setMode] = useState<Mode>("split");
  const ta = useRef<HTMLTextAreaElement>(null);

  function apply(s: (typeof SNIPPETS)[number]) {
    const el = ta.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = value.slice(a, b);
    const text = s.wrap ? `${s.wrap[0]}${sel || "text"}${s.wrap[1]}` : s.insert!;
    onChange(value.slice(0, a) + text + value.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + text.length, a + text.length); });
  }

  return (
    <div className={cn("overflow-hidden rounded-xl border bg-ink/60", invalid ? "border-bad/70" : "border-ink-line")}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-line bg-ink-surface px-2 py-1.5">
        <div className="flex gap-0.5" role="toolbar" aria-label="Formatting">
          {SNIPPETS.map((s) => (
            <button key={s.label} type="button" onClick={() => apply(s)} disabled={mode === "preview" || readOnly} aria-label={s.label} title={s.label}
              className="rounded-md p-1.5 text-text-muted hover:bg-ink-raised hover:text-text disabled:opacity-30"><s.icon className="h-4 w-4" /></button>
          ))}
        </div>
        <div className="flex gap-0.5" role="radiogroup" aria-label="Editor mode">
          {([["write", Pencil, "Write"], ["split", Columns2, "Split"], ["preview", Eye, "Preview"]] as const).map(([m, Icon, l]) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
              className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-xs", mode === m ? "bg-violet/20 text-violet-lav" : "text-text-muted hover:text-text", m === "split" && "hidden md:flex")}>
              <Icon className="h-3.5 w-3.5" aria-hidden />{l}
            </button>
          ))}
        </div>
      </div>
      <div className={cn("grid", mode === "split" && "md:grid-cols-2")}>
        {mode !== "preview" && (
          <textarea ref={ta} id={id} value={value} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} rows={rows} placeholder={placeholder} spellCheck
            className={cn("w-full resize-y bg-transparent px-4 py-3 font-mono text-[13px] leading-6 focus:outline-none", mode === "split" && "md:border-r md:border-ink-line")} />
        )}
        {mode !== "write" && (
          <div className={cn("max-h-[560px] overflow-auto px-5 py-4", mode === "split" && "hidden md:block")} aria-label="Preview">
            {value.trim() ? <Markdown source={value} /> : <p className="text-sm text-text-muted">Nothing to preview yet.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
