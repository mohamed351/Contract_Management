import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { StatusBadge, humanize } from "@/components/grid/StatusBadge";
import { Empty, Panel, ProgressBar, fmtDate, fmtDateTime, money } from "@/components/portal/ui";
import { requirePortalContext } from "@/lib/portal";
import { portalProject } from "@/lib/portal-data";

export const metadata: Metadata = { title: "Project" };

const TASK_ORDER = ["ToDo", "InProgress", "Blocked", "Reopened", "Completed"];
const BAR: Record<string, string> = {
  ToDo: "bg-brand-secondary", InProgress: "bg-accent", Blocked: "bg-danger", Reopened: "bg-warning", Completed: "bg-success",
};

async function Project({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePortalContext();
  const d = await portalProject(ctx, id);
  if (!d) notFound();
  const { project: p } = d;
  const total = d.tasksByStatus.reduce((a, t) => a + t.count, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title" dir="auto">{p.name}</h1>
            <StatusBadge value={p.status} />
          </div>
          <p className="mt-1 text-sm text-muted"><span className="font-mono">{p.code}</span> · {fmtDate(p.startDate)} → {fmtDate(p.endDate)}</p>
        </div>
        <Link href={`/portal/tickets/new?projectId=${p.id}`} className="btn-accent"><Plus size={16} /> Open a ticket</Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Progress">
          <div className="space-y-5 p-6">
            <ProgressBar value={p.progress} label="Project progress" />
            {total > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-heading">Tasks · {total}</p>
                <div className="flex h-3 overflow-hidden rounded-full bg-surface-alt">
                  {TASK_ORDER.map((s) => {
                    const n = d.tasksByStatus.find((t) => t.status === s)?.count ?? 0;
                    return n ? <div key={s} className={BAR[s]} style={{ width: `${(n / total) * 100}%` }} title={`${humanize(s)}: ${n}`} /> : null;
                  })}
                </div>
                <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
                  {TASK_ORDER.map((s) => {
                    const n = d.tasksByStatus.find((t) => t.status === s)?.count ?? 0;
                    return (
                      <li key={s} className="flex items-center gap-1.5">
                        <span className={`size-2.5 rounded-full ${BAR[s]}`} /> {humanize(s)} <span className="font-semibold text-heading">{n}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {p.description && <p className="whitespace-pre-wrap text-sm text-fg" dir="auto">{p.description}</p>}
          </div>
        </Panel>

        <Panel title="Coming up">
          {d.upcoming.length === 0 ? (
            <Empty>No scheduled work.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {d.upcoming.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 px-6 py-3">
                  <bdi className="min-w-0 truncate text-sm text-fg">{t.title}</bdi>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="text-xs text-muted">due {fmtDate(t.dueDate)}</span>
                    <StatusBadge value={t.status} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={`Requirements · ${d.requirements.length}`}>
        {d.requirements.length === 0 ? (
          <Empty>No requirements shared yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-start text-xs uppercase text-muted">
                <tr><th className="px-6 py-2 text-start">Code</th><th className="px-6 py-2 text-start">Title</th><th className="px-6 py-2 text-start">Priority</th><th className="px-6 py-2 text-start">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {d.requirements.map((r) => (
                  <tr key={r.id}>
                    <td className="px-6 py-2 font-mono text-xs text-muted">{r.code}</td>
                    <td className="px-6 py-2"><bdi>{r.title}</bdi></td>
                    <td className="px-6 py-2"><StatusBadge value={r.priority} /></td>
                    <td className="px-6 py-2"><StatusBadge value={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Contracts">
          {d.contracts.length === 0 ? (
            <Empty>No contracts for this project.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {d.contracts.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-6 py-3">
                  <span className="min-w-0">
                    <bdi className="block truncate text-sm font-medium text-heading">{c.title}</bdi>
                    <span className="text-xs text-muted"><span className="font-mono">{c.number}</span> · {money(c.value, c.currency)} · ends {fmtDate(c.endDate)}</span>
                  </span>
                  <StatusBadge value={c.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Tickets">
          {d.tickets.length === 0 ? (
            <Empty>No tickets for this project.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {d.tickets.map((t) => (
                <li key={t.id}>
                  <Link href={`/portal/tickets/${t.id}`} className="flex items-center justify-between gap-3 px-6 py-3 hover:bg-surface-hover">
                    <span className="min-w-0">
                      <bdi className="block truncate text-sm font-medium text-heading">{t.subject}</bdi>
                      <span className="text-xs text-muted"><span className="font-mono">{t.number}</span> · updated {fmtDateTime(t.updatedAt)}</span>
                    </span>
                    <StatusBadge value={t.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

export default function Page({ params }: PageProps<"/portal/projects/[id]">) {
  return (
    <>
      <Link href="/portal/projects" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium">
        <ArrowLeft size={16} className="rtl:rotate-180" /> Projects
      </Link>
      <Suspense fallback={<div className="space-y-6"><div className="h-10 w-72 animate-pulse rounded bg-surface-alt" /><div className="card h-64 animate-pulse" /></div>}>
        <Project params={params} />
      </Suspense>
    </>
  );
}
