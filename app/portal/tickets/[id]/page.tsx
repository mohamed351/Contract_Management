import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { StatusBadge, humanize } from "@/components/grid/StatusBadge";
import { TicketActions } from "@/components/portal/TicketActions";
import { fmtDateTime } from "@/components/portal/ui";
import { requirePortalContext } from "@/lib/portal";
import { portalTicket } from "@/lib/portal-data";
import { listComments } from "@/lib/tickets";

export const metadata: Metadata = { title: "Ticket" };

const STATUS_HELP: Record<string, string> = {
  Open: "We have received your ticket.",
  InProgress: "We are working on it.",
  WaitingOnClient: "We need your answer — please reply below.",
  Resolved: "We think this is solved. Reply if it is not, or mark it as solved.",
  Closed: "This ticket is closed. Replying reopens it.",
};

async function Ticket({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePortalContext();
  const t = await portalTicket(ctx, id);
  if (!t) notFound();
  const comments = await listComments(t.id, { includeInternal: false, companyId: ctx.companyId });

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="page-title" dir="auto">{t.subject}</h1>
          <StatusBadge value={t.status} />
        </div>
        <p className="mt-1 text-sm text-muted">
          <span className="font-mono">{t.number}</span> · {humanize(t.category)} · {t.priority} priority
          {t.project && <> · <Link href={`/portal/projects/${t.project.id}`}><bdi>{t.project.name}</bdi></Link></>}
          {t.assignee?.user.name && <> · handled by <bdi>{t.assignee.user.name}</bdi></>}
        </p>
        <p className={`mt-3 rounded-lg px-4 py-2 text-sm ${t.status === "WaitingOnClient" ? "bg-warning/20 text-warning" : "bg-surface-alt text-muted"}`}>
          {STATUS_HELP[t.status]}
        </p>
      </div>

      <section className="card" aria-label="Conversation">
        <div className="space-y-4 p-6">
          <article className="rounded-lg border border-accent/40 bg-accent/5 p-4">
            <p className="mb-1 text-xs text-muted">
              <bdi className="font-semibold text-heading">{t.createdBy?.name ?? t.createdBy?.email ?? "You"}</bdi> · {fmtDateTime(t.createdAt)}
            </p>
            <p className="whitespace-pre-wrap text-sm text-fg" dir="auto">{t.body}</p>
          </article>
          {comments.map((c) => (
            <article key={c.id} className={`rounded-lg border p-4 ${c.author.isStaff ? "border-line bg-surface-alt" : "border-accent/40 bg-accent/5"}`}>
              <p className="mb-1 text-xs text-muted">
                <bdi className="font-semibold text-heading">{c.author.name}</bdi>
                {c.author.isStaff && <span className="ms-2 badge bg-brand/10 text-primary">Support team</span>} · {fmtDateTime(c.createdAt)}
              </p>
              <p className="whitespace-pre-wrap text-sm text-fg" dir="auto">{c.body}</p>
            </article>
          ))}
        </div>
        <TicketActions ticketId={t.id} status={t.status} />
      </section>
    </div>
  );
}

export default function Page({ params }: PageProps<"/portal/tickets/[id]">) {
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/portal/tickets" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium">
        <ArrowLeft size={16} className="rtl:rotate-180" /> Support
      </Link>
      <Suspense fallback={<div className="space-y-4"><div className="h-10 w-80 animate-pulse rounded bg-surface-alt" /><div className="card h-72 animate-pulse" /></div>}>
        <Ticket params={params} />
      </Suspense>
    </div>
  );
}
