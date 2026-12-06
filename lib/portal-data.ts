import "server-only";
import { db } from "@/lib/db";
import { CLIENT_REQUIREMENT_STATUSES, clientScope, type PortalContext } from "@/lib/portal";

/**
 * Read models for the client portal. Every query starts from clientScope(ctx), so only the
 * signed-in client's rows are ever read; ids from the URL are only used inside that scope.
 */

const OPEN_TICKET = { status: { in: ["Open", "InProgress", "WaitingOnClient"] as ("Open" | "InProgress" | "WaitingOnClient")[] } };

export async function portalOverview(ctx: PortalContext) {
  const [projects, contracts, openTickets, waitingOnYou, recentTickets] = await Promise.all([
    db.project.findMany({
      where: clientScope.projects(ctx),
      orderBy: [{ status: "asc" }, { name: "asc" }],
      select: {
        id: true, code: true, name: true, status: true, progress: true, startDate: true, endDate: true,
        _count: { select: { tasks: true } },
      },
    }),
    db.contract.count({ where: { ...clientScope.contracts(ctx), status: { in: ["Signed", "Active"] } } }),
    db.supportTicket.count({ where: { ...clientScope.tickets(ctx), ...OPEN_TICKET } }),
    db.supportTicket.count({ where: { ...clientScope.tickets(ctx), status: "WaitingOnClient" } }),
    db.supportTicket.findMany({
      where: clientScope.tickets(ctx),
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, number: true, subject: true, status: true, updatedAt: true },
    }),
  ]);
  const active = projects.filter((p) => p.status === "Active");
  const avgProgress = active.length ? Math.round(active.reduce((a, p) => a + p.progress, 0) / active.length) : null;
  return { projects, activeProjects: active.length, avgProgress, contracts, openTickets, waitingOnYou, recentTickets };
}

export async function portalProjects(ctx: PortalContext) {
  const projects = await db.project.findMany({
    where: clientScope.projects(ctx),
    orderBy: [{ status: "asc" }, { name: "asc" }],
    select: { id: true, code: true, name: true, status: true, progress: true, startDate: true, endDate: true },
  });
  const ids = projects.map((p) => p.id);
  const tasks = ids.length
    ? await db.task.groupBy({ by: ["projectId", "status"], where: { companyId: ctx.companyId, projectId: { in: ids } }, _count: { _all: true } })
    : [];
  return projects.map((p) => {
    const mine = tasks.filter((t) => t.projectId === p.id);
    const total = mine.reduce((a, t) => a + t._count._all, 0);
    const done = mine.filter((t) => t.status === "Completed").reduce((a, t) => a + t._count._all, 0);
    return { ...p, tasksTotal: total, tasksDone: done };
  });
}

export async function portalProject(ctx: PortalContext, id: string) {
  const project = await db.project.findFirst({
    where: { ...clientScope.projects(ctx), id },
    select: {
      id: true, code: true, name: true, description: true, status: true, progress: true, startDate: true, endDate: true,
    },
  });
  if (!project) return null;
  const [tasksByStatus, upcoming, requirements, contracts, tickets] = await Promise.all([
    db.task.groupBy({ by: ["status"], where: { companyId: ctx.companyId, projectId: id }, _count: { _all: true } }),
    db.task.findMany({
      where: { companyId: ctx.companyId, projectId: id, status: { not: "Completed" }, dueDate: { not: null } },
      orderBy: { dueDate: "asc" },
      take: 8,
      select: { id: true, title: true, status: true, dueDate: true },
    }),
    db.requirement.findMany({
      where: { companyId: ctx.companyId, projectId: id, status: { in: [...CLIENT_REQUIREMENT_STATUSES] } },
      orderBy: { code: "asc" },
      select: { id: true, code: true, title: true, status: true, priority: true },
    }),
    db.contract.findMany({
      where: { ...clientScope.contracts(ctx), projectId: id },
      orderBy: { number: "asc" },
      select: { id: true, number: true, title: true, status: true, value: true, currency: true, endDate: true },
    }),
    db.supportTicket.findMany({
      where: { ...clientScope.tickets(ctx), projectId: id },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: { id: true, number: true, subject: true, status: true, updatedAt: true },
    }),
  ]);
  return {
    project,
    tasksByStatus: tasksByStatus.map((t) => ({ status: t.status, count: t._count._all })),
    upcoming,
    requirements,
    contracts: contracts.map((c) => ({ ...c, value: c.value?.toNumber() ?? null })),
    tickets,
  };
}

export async function portalContracts(ctx: PortalContext) {
  const rows = await db.contract.findMany({
    where: clientScope.contracts(ctx),
    orderBy: [{ startDate: "desc" }, { number: "asc" }],
    select: {
      id: true, number: true, title: true, status: true, value: true, currency: true, startDate: true, endDate: true, signedAt: true,
      project: { select: { id: true, name: true } },
      contractType: { select: { name: true } },
    },
  });
  // A contract's project link is only shown when the project is one of this client's.
  const visible = new Set((await db.project.findMany({ where: clientScope.projects(ctx), select: { id: true } })).map((p) => p.id));
  return rows.map((c) => ({
    ...c,
    value: c.value?.toNumber() ?? null,
    project: c.project && visible.has(c.project.id) ? c.project : null,
  }));
}

export async function portalTickets(ctx: PortalContext) {
  return db.supportTicket.findMany({
    where: clientScope.tickets(ctx),
    orderBy: [{ updatedAt: "desc" }],
    select: {
      id: true, number: true, subject: true, status: true, priority: true, category: true, createdAt: true, updatedAt: true,
      project: { select: { name: true } },
      _count: { select: { comments: { where: { isInternal: false } } } },
    },
  });
}

export async function portalTicket(ctx: PortalContext, id: string) {
  const t = await db.supportTicket.findFirst({
    where: { ...clientScope.tickets(ctx), id },
    select: {
      id: true, number: true, subject: true, body: true, status: true, priority: true, category: true,
      createdAt: true, updatedAt: true, resolvedAt: true, closedAt: true,
      project: { select: { id: true, name: true } },
      createdBy: { select: { name: true, email: true } },
      assignee: { select: { user: { select: { name: true } } } },
    },
  });
  return t;
}

/** Projects the client can raise a ticket on. */
export async function portalProjectOptions(ctx: PortalContext) {
  return db.project.findMany({
    where: { ...clientScope.projects(ctx), status: { not: "Cancelled" } },
    orderBy: { name: "asc" },
    select: { id: true, code: true, name: true },
  });
}
