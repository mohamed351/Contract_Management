"use client";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

/** Client reply box + "mark as solved". Server components re-render via router.refresh(). */
export function TicketActions({ ticketId, status }: { ticketId: string; status: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState<"reply" | "close" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const closed = status === "Closed";

  const call = async (path: string, payload?: unknown) => {
    const res = await fetch(`/api/portal/tickets/${encodeURIComponent(ticketId)}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload ?? {}),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error?.details?.body ?? data?.error?.message ?? `${res.status} ${res.statusText}`);
  };

  const reply = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim() || busy) return;
    setBusy("reply");
    setError(null);
    try {
      await call("comments", { body });
      setBody("");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const close = async () => {
    if (busy) return;
    setBusy("close");
    setError(null);
    try {
      await call("close");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <form onSubmit={reply} className="space-y-3 border-t border-line p-6">
      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-2 text-sm text-danger">{error}</p>}
      <label htmlFor="reply" className="block text-sm font-medium text-heading">Add a reply</label>
      <textarea
        id="reply"
        rows={4}
        maxLength={8000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        dir="auto"
        className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg outline-none focus:border-accent focus:ring-3 focus:ring-accent/20"
        placeholder={closed || status === "Resolved" ? "Replying reopens the ticket…" : "Write your message…"}
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!closed && (
          <button type="button" onClick={close} className="btn-outline" disabled={busy !== null}>
            {busy === "close" ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Mark as solved
          </button>
        )}
        <button type="submit" className="btn-primary" disabled={busy !== null || !body.trim()}>
          {busy === "reply" ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Send reply
        </button>
      </div>
    </form>
  );
}
