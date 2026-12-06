import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StatusBadge } from "@/components/grid/StatusBadge";
import { Empty, ProgressBar, fmtDate } from "@/components/portal/ui";
import { PageHeader } from "@/components/shell/PageHeader";
import { requirePortalContext } from "@/lib/portal";
import { portalProjects } from "@/lib/portal-data";

export const metadata: Metadata = { title: "Projects" };

async function Projects() {
  const ctx = await requirePortalContext();
  const projects = await portalProjects(ctx);
  if (projects.length === 0) return <div className="card"><Empty>No projects yet.</Empty></div>;
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {projects.map((p) => (
        <Link key={p.id} href={`/portal/projects/${p.id}`} className="card flex flex-col gap-3 p-5 transition-shadow hover:shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <bdi className="block truncate font-semibold text-heading">{p.name}</bdi>
              <span className="font-mono text-xs text-muted">{p.code}</span>
            </div>
            <StatusBadge value={p.status} />
          </div>
          <ProgressBar value={p.progress} label={`${p.name} progress`} />
          <div className="flex justify-between text-xs text-muted">
            <span>{p.tasksDone} / {p.tasksTotal} tasks done</span>
            <span>{fmtDate(p.startDate)} → {fmtDate(p.endDate)}</span>
          </div>
        </Link>
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <>
      <PageHeader title="Projects" subtitle="Projects we deliver for you, with their current progress." />
      <Suspense fallback={<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="card h-36 animate-pulse" />)}</div>}>
        <Projects />
      </Suspense>
    </>
  );
}
