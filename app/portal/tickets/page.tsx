import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MessageSquare, Plus } from "lucide-react";
import { StatusBadge, humanize } from "@/components/grid/StatusBadge";
import { Empty, fmtDateTime } from "@/components/portal/ui";
import { PageHeader } from "@/components/shell/PageHeader";
import { requirePortalContext } from "@/lib/portal";
import { portalTickets } from "@/lib/portal-data";

export const metadata: Metadata = { title: "Support tickets" };

async function Tickets() {
  const ctx = await requirePortalContext();
  const rows = await portalTickets(ctx);
  if (rows.length === 0) return <div className="card"><Empty>No tickets yet. Open one whenever you need help.</Empty></div>;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-line text-xs uppercase text-muted">
          <tr>
            <th className="px-5 py-3 text-start">Number</th>
            <th className="px-5 py-3 text-start">Subject</th>
            <th className="px-5 py-3 text-start">Project</th>
            <th className="px-5 py-3 text-start">Category</th>
            <th className="px-5 py-3 text-start">Priority</th>
            <th className="px-5 py-3 text-start">Status</th>
            <th className="px-5 py-3 text-start">Updated</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((t) => (
            <tr key={t.id} className="hover:bg-surface-hover">
              <td className="px-5 py-3 font-mono text-xs text-muted">{t.number}</td>
              <td className="px-5 py-3">
                <Link href={`/portal/tickets/${t.id}`} className="font-medium"><bdi>{t.subject}</bdi></Link>
                {t._count.comments > 0 && (
                  <span className="ms-2 inline-flex items-center gap-1 text-xs text-muted"><MessageSquare size={12} /> {t._count.comments}</span>
                )}
              </td>
              <td className="px-5 py-3 text-muted"><bdi>{t.project?.name ?? "—"}</bdi></td>
              <td className="px-5 py-3 text-muted">{humanize(t.category)}</td>
              <td className="px-5 py-3"><StatusBadge value={t.priority} /></td>
              <td className="px-5 py-3"><StatusBadge value={t.status} /></td>
              <td className="px-5 py-3 whitespace-nowrap text-muted">{fmtDateTime(t.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Page() {
  return (
    <>
      <PageHeader
        title="Support"
        subtitle="Questions, problems and change requests. We reply here."
        actions={<Link href="/portal/tickets/new" className="btn-accent"><Plus size={16} /> New ticket</Link>}
      />
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Tickets />
      </Suspense>
    </>
  );
}
