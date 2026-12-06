"use client";
import { Loader2, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { humanize } from "@/components/grid/StatusBadge";

const CATEGORIES = ["Question", "Bug", "ChangeRequest", "Access", "Other"];
const PRIORITIES = ["Low", "Medium", "High", "Critical"];

const input =
  "w-full rounded-lg border bg-surface px-3 py-2 text-sm text-fg outline-none transition-colors focus:border-accent focus:ring-3 focus:ring-accent/20";

export function NewTicketForm({ projects, presetProjectId }: { projects: { id: string; code: string; name: string }[]; presetProjectId?: string }) {
  const router = useRouter();
  const [values, setValues] = useState({
    subject: "",
    projectId: presetProjectId && projects.some((p) => p.id === presetProjectId) ? presetProjectId : "",
    category: "Question",
    priority: "Medium",
    body: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof values, v: string) => {
    setValues((s) => ({ ...s, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/portal/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, projectId: values.projectId || null }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrors(data?.error?.details ?? {});
        throw new Error(data?.error?.message ?? `${res.status} ${res.statusText}`);
      }
      router.push(`/portal/tickets/${data.id}`);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  };

  const err = (k: string) => errors[k] && <p id={`t-${k}-err`} className="mt-1 text-xs text-danger">{errors[k]}</p>;
  const cls = (k: string) => `${input} ${errors[k] ? "border-danger" : "border-line"}`;

  return (
    <form onSubmit={submit} noValidate className="card space-y-5 p-6">
      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{error}</p>}
      <div>
        <label htmlFor="t-subject" className="mb-1 block text-sm font-medium text-heading">Subject <span className="text-danger">*</span></label>
        <input id="t-subject" value={values.subject} maxLength={200} onChange={(e) => set("subject", e.target.value)} className={cls("subject")} dir="auto" aria-invalid={Boolean(errors.subject)} placeholder="Short summary of the request" />
        {err("subject")}
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        <div>
          <label htmlFor="t-project" className="mb-1 block text-sm font-medium text-heading">Project</label>
          <select id="t-project" value={values.projectId} onChange={(e) => set("projectId", e.target.value)} className={cls("projectId")}>
            <option value="">General (no project)</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
          </select>
          {err("projectId")}
        </div>
        <div>
          <label htmlFor="t-category" className="mb-1 block text-sm font-medium text-heading">Category</label>
          <select id="t-category" value={values.category} onChange={(e) => set("category", e.target.value)} className={cls("category")}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
          </select>
          {err("category")}
        </div>
        <div>
          <label htmlFor="t-priority" className="mb-1 block text-sm font-medium text-heading">Priority</label>
          <select id="t-priority" value={values.priority} onChange={(e) => set("priority", e.target.value)} className={cls("priority")}>
            {PRIORITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {err("priority")}
        </div>
      </div>
      <div>
        <label htmlFor="t-body" className="mb-1 block text-sm font-medium text-heading">Description <span className="text-danger">*</span></label>
        <textarea id="t-body" rows={8} maxLength={8000} value={values.body} onChange={(e) => set("body", e.target.value)} className={cls("body")} dir="auto" aria-invalid={Boolean(errors.body)} placeholder="What happened, what you expected, steps to reproduce, screenshots links…" />
        {err("body")}
      </div>
      <div className="flex justify-end gap-2">
        <Link href="/portal/tickets" className="btn-outline">Cancel</Link>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Submit ticket
        </button>
      </div>
    </form>
  );
}
