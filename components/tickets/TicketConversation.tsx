"use client";
import { Loader2, Lock, MessageSquare, Send } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useCan } from "@/components/shell/Permissions";

interface Comment {
  id: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
  author: { name: string; isStaff: boolean };
}
interface Meta {
  number: string;
  source: string;
  createdByName: string | null;
  createdAt: string;
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

/** Staff view of a ticket's conversation: replies to the client and internal notes. */
export function TicketConversation() {
  const { id } = useParams<{ id: string }>();
  const canReply = useCan("tickets.manage");
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/tickets/${encodeURIComponent(id)}/comments`, { signal: ctrl.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error?.message ?? `${res.status} ${res.statusText}`);
        setComments(data);
      })
      .catch((e: Error) => e.name !== "AbortError" && setError(e.message));
    const q = new URLSearchParams({ $filter: `id eq '${id.replace(/'/g, "''")}'`, $select: "number,source,createdByName,createdAt" });
    fetch(`/api/odata/Tickets?${q}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d) => setMeta(d?.value?.[0] ?? null))
      .catch(() => {});
    return () => ctrl.abort();
  }, [id]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(id)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body, isInternal: internal }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error?.details?.body ?? data?.error?.message ?? `${res.status} ${res.statusText}`);
      setComments(data);
      setBody("");
      setInternal(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="card" aria-labelledby="conversation-title">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-6 py-4">
        <div>
          <h2 id="conversation-title" className="flex items-center gap-2 font-bold text-heading">
            <MessageSquare size={18} /> Conversation {meta && <span className="font-mono text-sm text-muted">{meta.number}</span>}
          </h2>
          {meta && (
            <p className="mt-0.5 text-sm text-muted">
              Opened {meta.source === "client" ? "in the client portal" : "by staff"}
              {meta.createdByName && <> by <bdi>{meta.createdByName}</bdi></>} · {when(meta.createdAt)}
            </p>
          )}
        </div>
        <p className="text-xs text-muted">Internal notes are never shown to the client.</p>
      </header>

      <div className="space-y-4 p-6">
        {comments === null && !error && <div className="h-20 animate-pulse rounded-lg bg-surface-alt" />}
        {comments?.length === 0 && <p className="text-sm text-muted">No replies yet.</p>}
        {comments?.map((c) => (
          <article
            key={c.id}
            className={`rounded-lg border p-4 ${
              c.isInternal ? "border-warning/40 bg-warning/10" : c.author.isStaff ? "border-line bg-surface-alt" : "border-accent/40 bg-accent/5"
            }`}
          >
            <p className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
              <bdi className="font-semibold text-heading">{c.author.name}</bdi>
              <span>{c.author.isStaff ? "Staff" : "Client"}</span>
              {c.isInternal && (
                <span className="inline-flex items-center gap-1 font-semibold text-warning"><Lock size={12} /> Internal note</span>
              )}
              <span>· {when(c.createdAt)}</span>
            </p>
            <p className="whitespace-pre-wrap text-sm text-fg" dir="auto">{c.body}</p>
          </article>
        ))}

        {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-2 text-sm text-danger">{error}</p>}

        {canReply && (
          <form onSubmit={send} className="space-y-3 border-t border-line pt-4">
            <label htmlFor="reply" className="block text-sm font-medium text-heading">{internal ? "Internal note" : "Reply to the client"}</label>
            <textarea
              id="reply"
              rows={4}
              maxLength={8000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              dir="auto"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg outline-none focus:border-accent focus:ring-3 focus:ring-accent/20"
              placeholder={internal ? "Visible to staff only…" : "Write a reply the client will see in the portal…"}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-sm text-fg">
                <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} className="size-4 accent-accent" />
                Internal note (staff only)
              </label>
              <button type="submit" className="btn-primary" disabled={sending || !body.trim()}>
                {sending ? <Loader2 size={16} className="animate-spin" /> : internal ? <Lock size={16} /> : <Send size={16} />}
                {internal ? "Add note" : "Send reply"}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
