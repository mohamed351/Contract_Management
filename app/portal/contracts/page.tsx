import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StatusBadge } from "@/components/grid/StatusBadge";
import { Empty, fmtDate, money } from "@/components/portal/ui";
import { PageHeader } from "@/components/shell/PageHeader";
import { requirePortalContext } from "@/lib/portal";
import { portalContracts } from "@/lib/portal-data";

export const metadata: Metadata = { title: "Contracts" };

async function Contracts() {
  const ctx = await requirePortalContext();
  const rows = await portalContracts(ctx);
  if (rows.length === 0) return <div className="card"><Empty>No contracts yet.</Empty></div>;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-line text-xs uppercase text-muted">
          <tr>
            <th className="px-5 py-3 text-start">Number</th>
            <th className="px-5 py-3 text-start">Title</th>
            <th className="px-5 py-3 text-start">Project</th>
            <th className="px-5 py-3 text-start">Type</th>
            <th className="px-5 py-3 text-end">Value</th>
            <th className="px-5 py-3 text-start">Term</th>
            <th className="px-5 py-3 text-start">Signed</th>
            <th className="px-5 py-3 text-start">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((c) => (
            <tr key={c.id} className="hover:bg-surface-hover">
              <td className="px-5 py-3 font-mono text-xs text-muted">{c.number}</td>
              <td className="px-5 py-3 font-medium text-heading"><bdi>{c.title}</bdi></td>
              <td className="px-5 py-3">{c.project ? <Link href={`/portal/projects/${c.project.id}`}><bdi>{c.project.name}</bdi></Link> : "—"}</td>
              <td className="px-5 py-3 text-muted">{c.contractType?.name ?? "—"}</td>
              <td className="px-5 py-3 text-end whitespace-nowrap">{money(c.value, c.currency)}</td>
              <td className="px-5 py-3 whitespace-nowrap text-muted">{fmtDate(c.startDate)} → {fmtDate(c.endDate)}</td>
              <td className="px-5 py-3 whitespace-nowrap text-muted">{fmtDate(c.signedAt)}</td>
              <td className="px-5 py-3"><StatusBadge value={c.status} /></td>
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
      <PageHeader title="Contracts" subtitle="Contracts between you and us." />
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Contracts />
      </Suspense>
    </>
  );
}
