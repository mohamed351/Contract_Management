import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { FileBarChart, Pencil, Plus } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { db } from "@/lib/db";
import { requireTenantContext } from "@/lib/tenant";

export const metadata: Metadata = { title: "Reports" };

async function ReportList() {
  let reports;
  try {
    const { companyId } = await requireTenantContext();
    reports = await db.reportDefinition.findMany({
      where: { companyId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, description: true, updatedAt: true },
    });
  } catch (e) {
    unstable_rethrow(e);
    return <p className="card p-5 text-danger">{(e as Error).message}</p>;
  }

  if (reports.length === 0) {
    return (
      <div className="card flex flex-col items-center gap-3 p-10 text-center">
        <FileBarChart size={36} className="text-accent" />
        <p className="font-semibold text-heading">No reports yet</p>
        <p className="max-w-md text-sm text-muted">
          Design one with the report designer. Data comes from this workspace&apos;s OData service
          (Projects, Tasks, Requirements, Contracts, Cost Requests, Clients).
        </p>
      </div>
    );
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {reports.map((r) => (
        <li key={r.id} className="card flex flex-col gap-3 p-5">
          <Link href={`/reports/${r.id}`} className="flex items-center gap-3 font-semibold text-heading hover:text-hover">
            <FileBarChart size={20} className="text-accent" /> {r.name}
          </Link>
          {r.description && <p className="text-sm text-muted">{r.description}</p>}
          <div className="mt-auto flex items-center justify-between text-xs text-muted">
            <span>Updated {r.updatedAt.toLocaleDateString("en-GB")}</span>
            <Link href={`/reports/${r.id}/design`} className="inline-flex items-center gap-1 font-semibold">
              <Pencil size={14} /> Design
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function ReportsPage() {
  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Banded reports built with react-my-report over the OData API."
        actions={
          <Link href="/reports/new" className="btn-accent">
            <Plus size={16} /> New report
          </Link>
        }
      />
      <Suspense fallback={<div className="card h-32 animate-pulse" />}>
        <ReportList />
      </Suspense>
    </>
  );
}
