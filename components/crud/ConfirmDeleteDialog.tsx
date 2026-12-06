"use client";
import { AlertTriangle, Loader2 } from "lucide-react";
import { useState } from "react";
import type { FormDef } from "@/lib/crud/forms";
import { Modal } from "./Modal";

interface Props {
  form: FormDef;
  id: string;
  label: string;
  onClose: () => void;
  onDeleted: (message: string) => void;
}

export function ConfirmDeleteDialog({ form, id, label, onClose, onDeleted }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/odata/${form.entitySet}/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? `${res.status} ${res.statusText}`);
      }
      onDeleted(`${form.title} deleted`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      title={`Delete ${form.title.toLowerCase()}?`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-outline" onClick={onClose} autoFocus>Cancel</button>
          <button type="button" className="btn bg-danger text-white hover:opacity-90" onClick={confirm} disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" />} Delete
          </button>
        </>
      }
    >
      <div className="flex gap-3">
        <AlertTriangle className="mt-0.5 shrink-0 text-danger" size={20} />
        <div className="space-y-2 text-sm">
          <p>
            <bdi className="font-semibold text-heading">{label}</bdi> will be permanently deleted.
          </p>
          {form.deleteWarning && <p className="text-muted">{form.deleteWarning}</p>}
          {error && <p role="alert" className="text-danger">{error}</p>}
        </div>
      </div>
    </Modal>
  );
}
