import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { AlertTriangle, Briefcase, CheckSquare, ClipboardCheck, FileSignature, Receipt } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { StatusBadge, humanize } from "@/components/grid/StatusBadge";
import { db } from "@/lib/db";
import { requireTenantContext } from "@/lib/tenant";

const DAY = 86_400_000;

async function getDashboard() {
  const { companyId } = await requireTenantContext();
  const now = new Date();
  const in60 = new Date(now.getTime() + 60 * DAY);
  const in14 = new Date(now.getTime() + 14 * DAY);
  const openTask = { companyId, status: { not: "Completed" as const } };

  const [
    activeProjects, openTasks, overdueTasks, pendingVerification, expiringContracts,
    pendingCost, approvedCost, tasksByStatus, upcoming,
  ] = await Promise.all([
    db.project.count({ where: { companyId, status: "Active" } }),
    db.task.count({ where: openTask }),
    db.task.count({ where: { ...openTask, dueDate: { lt: now } } }),
    db.requirement.count({ where: { companyId, status: "UnderVerification" } }),
    db.contract.count({ where: { companyId, status: { in: ["Active", "Signed"] }, endDate: { gte: now, lte: in60 } } }),
    db.costRequest.count({ where: { companyId, status: { in: ["Submitted", "UnderReview", "QuotationSent"] } } }),
    db.costRequest.aggregate({
      where: { companyId, status: { in: ["ClientApproved", "InProgress", "Completed"] } },
      _sum: { approvedCost: true },
    }),
    db.task.groupBy({ by: ["status"], where: { companyId }, _count: { _all: true } }),
    db.task.findMany({
      where: { ...openTask, dueDate: { gte: now, lte: in14 } },
      orderBy: { dueDate: "asc" },
      take: 8,
      select: { id: true, title: true, dueDate: true, status: true, project: { select: { name: true } } },
    }),
  ]);

  return {
    activeProjects, openTasks, overdueTasks, pendingVerification, expiringContracts, pendingCost,
    approvedCost: approvedCost._sum.approvedCost?.toNumber() ?? 0,
    tasksByStatus: tasksByStatus.map((t) => ({ status: t.status, count: t._count._all })),
    upcoming,
  };
}

function Kpi({ label, value, icon: Icon, href, tone = "primary" }: {
  label: string; value: string | number; icon: typeof Briefcase; href: string; tone?: "primary" | "danger" | "warning" | "info";
}) {
  const toneClass = { primary: "bg-brand/10 text-primary", danger: "bg-danger/15 text-danger", warning: "bg-warning/20 text-warning", info: "bg-accent/15 text-accent" }[tone];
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

function DashboardContent({ d }: { d: Awaited<ReturnType<typeof getDashboard>> }) {
  const totalTasks = d.tasksByStatus.reduce((a, b) => a + b.count, 0) || 1;
  const order = ["ToDo", "InProgress", "Blocked", "Reopened", "Completed"];
  const barColor: Record<string, string> = {
    ToDo: "bg-brand-secondary", InProgress: "bg-accent", Blocked: "bg-danger", Reopened: "bg-warning", Completed: "bg-success",
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Kpi label="Active projects" value={d.activeProjects} icon={Briefcase} href="/projects" />
        <Kpi label={`Open tasks · ${d.overdueTasks} overdue`} value={d.openTasks} icon={CheckSquare} href="/tasks" tone={d.overdueTasks ? "danger" : "primary"} />
        <Kpi label="Awaiting client verification" value={d.pendingVerification} icon={ClipboardCheck} href="/requirements" tone="info" />
        <Kpi label="Contracts expiring in 60 days" value={d.expiringContracts} icon={FileSignature} href="/contracts" tone={d.expiringContracts ? "warning" : "primary"} />
        <Kpi label="Cost requests pending" value={d.pendingCost} icon={Receipt} href="/cost-requests" tone="warning" />
        <Kpi label="Approved additional cost" value={d.approvedCost.toLocaleString("en-US", { maximumFractionDigits: 0 })} icon={Receipt} href="/cost-requests" />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 font-bold text-heading">Tasks by status</h2>
          <div className="space-y-3">
            {order.map((s) => {
              const count = d.tasksByStatus.find((t) => t.status === s)?.count ?? 0;
              return (
                <div key={s} className="grid grid-cols-[110px_1fr_40px] items-center gap-3 text-sm">
                  <span className="text-muted">{humanize(s)}</span>
                  <div className="h-2 rounded-full bg-surface-alt">
                    <div className={`h-2 rounded-full ${barColor[s]}`} style={{ width: `${(count / totalTasks) * 100}%` }} />
                  </div>
                  <span className="text-end font-semibold text-heading">{count}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 font-bold text-heading">Due in the next 14 days</h2>
          {d.upcoming.length === 0 ? (
            <p className="text-sm text-muted">Nothing due soon.</p>
          ) : (
            <ul className="divide-y divide-line">
              {d.upcoming.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-fg">{t.title}</span>
                    <span className="text-xs text-muted">{t.project.name}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <StatusBadge value={t.status} />
                    <span className="w-20 text-end text-xs text-muted">
                      {t.dueDate?.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="card h-[86px] animate-pulse" />)}
    </div>
  );
}

async function SafeDashboard() {
  let data: Awaited<ReturnType<typeof getDashboard>> | null = null;
  let error: string | null = null;
  try {
    data = await getDashboard();
  } catch (e) {
    unstable_rethrow(e);
    error = (e as Error).message;
  }
  if (!data) {
    return (
      <div className="card flex items-center gap-3 p-5 text-danger">
        <AlertTriangle size={20} /> {error}
      </div>
    );
  }
  return <DashboardContent d={data} />;
}

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" subtitle="Projects, delivery, contracts and costs at a glance." />
      <Suspense fallback={<DashboardSkeleton />}>
        <SafeDashboard />
      </Suspense>
    </>
  );
}
