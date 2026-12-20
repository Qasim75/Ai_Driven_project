import { useState, type ReactNode } from "react";
import { Dialog } from "./dialog";
import { Button } from "./button";

/** Confirmation dialog for destructive or irreversible actions. */
export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel = "Confirm", danger }: {
  open: boolean; onClose: () => void; onConfirm: () => Promise<unknown> | void; title: string; children?: ReactNode; confirmLabel?: string; danger?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title={title} tone={danger ? "danger" : "default"} description={children}>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant={danger ? "danger" : "primary"} loading={busy} onClick={async () => { setBusy(true); try { await onConfirm(); onClose(); } finally { setBusy(false); } }}>{confirmLabel}</Button>
      </div>
    </Dialog>
  );
}
