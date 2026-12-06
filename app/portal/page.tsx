import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Briefcase, FileSignature, Gauge, LifeBuoy, Plus } from "lucide-react";
import { StatusBadge } from "@/components/grid/StatusBadge";
import { Empty, Panel, ProgressBar, fmtDate, fmtDateTime } from "@/components/portal/ui";
import { PageHeader } from "@/components/shell/PageHeader";
import { requirePortalContext } from "@/lib/portal";
import { portalOverview } from "@/lib/portal-data";

export const metadata: Metadata = { title: "Client portal" };

function Kpi({ label, value, icon: Icon, href, tone = "primary" }: {
  label: string; value: string | number; icon: typeof Briefcase; href: string; tone?: "primary" | "warning" | "info";
}) {
  const toneClass = { primary: "bg-brand/10 text-primary", warning: "bg-warning/20 text-warning", info: "bg-accent/15 text-accent" }[tone];
  return (
    <Link href={href} className="card flex items-center gap-4 p-5 transition-shadow hover:shadow-md">
      <span className={`grid size-11 place-items-center rounded-xl ${toneClass}`}><Icon size={22} /></span>
      <span>
        <span className="block text-2xl font-bold text-heading">{value}</span>
        <span className="text-sm text-muted">{label}</span>
      </span>
    </Link>
  );
}

async function Overview() {
  const ctx = await requirePortalContext();
  const d = await portalOverview(ctx);
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">Welcome, <bdi className="font-semibold text-heading">{ctx.userName}</bdi>.</p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Active projects" value={d.activeProjects} icon={Briefcase} href="/portal/projects" />
        <Kpi label="Average progress" value={d.avgProgress == null ? "—" : `${d.avgProgress}%`} icon={Gauge} href="/portal/projects" tone="info" />
        <Kpi label="Signed / active contracts" value={d.contracts} icon={FileSignature} href="/portal/contracts" />
        <Kpi
          label={d.waitingOnYou ? `Open tickets · ${d.waitingOnYou} waiting on you` : "Open tickets"}
          value={d.openTickets}
          icon={LifeBuoy}
          href="/portal/tickets"
          tone={d.waitingOnYou ? "warning" : "primary"}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Project progress">
          {d.projects.length === 0 ? (
            <Empty>No projects yet.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {d.projects.map((p) => (
                <li key={p.id}>
                  <Link href={`/portal/projects/${p.id}`} className="block px-6 py-4 hover:bg-surface-hover">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0">
                        <bdi className="font-semibold text-heading">{p.name}</bdi>
                        <span className="ms-2 font-mono text-xs text-muted">{p.code}</span>
                      </span>
                      <StatusBadge value={p.status} />
                    </div>
                    <ProgressBar value={p.progress} label={`${p.name} progress`} />
                    <p className="mt-1 text-xs text-muted">{fmtDate(p.startDate)} → {fmtDate(p.endDate)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Recent tickets"
          action={<Link href="/portal/tickets/new" className="btn-accent px-3 py-1.5 text-sm"><Plus size={16} /> New ticket</Link>}
        >
          {d.recentTickets.length === 0 ? (
            <Empty>No tickets. Need help? Open a ticket.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {d.recentTickets.map((t) => (
                <li key={t.id}>
                  <Link href={`/portal/tickets/${t.id}`} className="block px-6 py-3 hover:bg-surface-hover">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-muted">{t.number}</span>
                      <StatusBadge value={t.status} />
                    </div>
                    <bdi className="mt-1 block truncate text-sm font-medium text-heading">{t.subject}</bdi>
                    <span className="text-xs text-muted">Updated {fmtDateTime(t.updatedAt)}</span>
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

export default function Page() {
  return (
    <>
      <PageHeader title="Overview" subtitle="Your projects, contracts and support requests at a glance." />
      <Suspense fallback={<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="card h-24 animate-pulse" />)}</div>}>
        <Overview />
      </Suspense>
    </>
  );
}
