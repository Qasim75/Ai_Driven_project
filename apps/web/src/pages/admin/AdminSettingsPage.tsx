import { useState } from "react";
import { Settings2 } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import type { Setting } from "./types";

function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={onChange}
      className={cn("relative h-6 w-11 rounded-full transition-colors disabled:opacity-50", checked ? "bg-violet" : "bg-ink-raised border border-ink-line")}>
      <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all", checked ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

/** Settings whose feature does not exist yet are shown but locked, so they can't imply working features. */
const LOCKED: Record<string, string> = { "ai.enabled": "AI Judge ships in Module 5", "execution.enabled": "Code execution ships in Module 4" };

export function AdminSettingsPage() {
  const { data, error, loading, reload } = useApi<{ items: Setting[] }>("/admin/settings");
  const [busy, setBusy] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  async function save(key: string, value: string | boolean | number) {
    setBusy(key); setSaveError(null);
    try { await api(`/admin/settings/${encodeURIComponent(key)}`, { method: "PATCH", json: { value } }); reload(); }
    catch (e) { setSaveError((e as Error).message); }
    finally { setBusy(null); }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div><p className="label">control center</p><h1 className="mt-1 text-2xl font-semibold">Platform settings</h1></div>
      {saveError && <ErrorState message={saveError} />}
      {loading && !data ? <LoadingState /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.items.length ? (
        <EmptyState icon={Settings2} title="No settings found">Run the database seed to create default settings.</EmptyState>
      ) : (
        <ul className="divide-y divide-ink-line rounded-xl border border-ink-line bg-ink-surface/60">
          {data.items.map((s) => (
            <li key={s.key} id={s.key.startsWith("ai.") ? "ai" : undefined} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <div className="flex-1">
                <p className="font-mono text-sm text-violet-lav">{s.key}</p>
                <p className="text-xs text-text-muted">{s.description}{LOCKED[s.key] && <> · <span className="text-warn">{LOCKED[s.key]}</span></>}</p>
              </div>
              {typeof s.value === "boolean" ? (
                <Toggle checked={s.value} label={s.key} disabled={busy === s.key || !!LOCKED[s.key]} onChange={() => save(s.key, !s.value)} />
              ) : (
                <div className="flex gap-2">
                  <Input aria-label={s.key} className="h-9 w-56" value={drafts[s.key] ?? String(s.value)} onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })} />
                  <Button size="sm" variant="secondary" loading={busy === s.key} disabled={(drafts[s.key] ?? String(s.value)) === String(s.value)}
                    onClick={() => save(s.key, typeof s.value === "number" ? Number(drafts[s.key]) : drafts[s.key]!)}>Save</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
