import "server-only";
import { db } from "@/lib/db";
import { CrudError, isUniqueViolation, ValidationError } from "@/lib/crud/errors";
import { nextTicketNumber, stampStatus } from "@/lib/crud/custom/tickets";
import * as E from "@/lib/generated/prisma/enums";
import type { PortalContext } from "@/lib/portal";

/**
 * Ticket conversation + client-portal ticket actions. Staff create / edit tickets through the
 * generic CRUD layer (lib/crud); this module covers what is not a plain form.
 */

export const MAX_COMMENT = 8000;

export interface TicketCommentDto {
  id: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
  author: { name: string; isStaff: boolean };
}

function text(raw: unknown, label: string, max: number, field: string) {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v) throw new ValidationError({ [field]: `${label} is required` });
  if (v.length > max) throw new ValidationError({ [field]: `${label} must be at most ${max} characters` });
  return v;
}

/** Comments of a ticket, oldest first. Client users never get internal notes. */
export async function listComments(ticketId: string, opts: { includeInternal: boolean; companyId: string }): Promise<TicketCommentDto[]> {
  const rows = await db.ticketComment.findMany({
    where: { ticketId, ticket: { companyId: opts.companyId }, ...(opts.includeInternal ? {} : { isInternal: false }) },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      body: true,
      isInternal: true,
      createdAt: true,
      author: {
        select: {
          name: true,
          email: true,
          memberships: { where: { companyId: opts.companyId }, select: { id: true }, take: 1 },
        },
      },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    isInternal: r.isInternal,
    createdAt: r.createdAt.toISOString(),
    author: { name: r.author.name || r.author.email, isStaff: r.author.memberships.length > 0 },
  }));
}

/** Staff reply or internal note. Replying to a ticket waiting on staff moves it to In progress. */
export async function addStaffComment(companyId: string, userId: string, ticketId: string, input: { body?: unknown; isInternal?: unknown }) {
  const body = text(input.body, "Message", MAX_COMMENT, "body");
  const isInternal = input.isInternal === true;
  const ticket = await db.supportTicket.findFirst({ where: { id: ticketId, companyId }, select: { id: true, status: true } });
  if (!ticket) throw new CrudError(404, "Ticket not found");
  await db.$transaction(async (tx) => {
    await tx.ticketComment.create({ data: { ticketId, authorId: userId, body, isInternal } });
    await tx.supportTicket.update({
      where: { id: ticketId },
      data: !isInternal && ticket.status === "Open" ? { status: "InProgress" } : { updatedAt: new Date() },
    });
  });
}

// ───────────────────────────── client portal ─────────────────────────────

const CLIENT_CATEGORIES = Object.values(E.TicketCategory) as string[];
const PRIORITIES = Object.values(E.Priority) as string[];

/** Ticket of the portal user's client, or 404. */
async function portalTicket(ctx: PortalContext, id: string) {
  const t = await db.supportTicket.findFirst({
    where: { id, companyId: ctx.companyId, clientId: ctx.clientId },
    select: { id: true, status: true },
  });
  if (!t) throw new CrudError(404, "Ticket not found");
  return t;
}

export async function createPortalTicket(ctx: PortalContext, input: Record<string, unknown>) {
  const errors: Record<string, string> = {};
  const read = <T>(fn: () => T) => {
    try {
      return fn();
    } catch (e) {
      if (e instanceof ValidationError) Object.assign(errors, e.details);
      else throw e;
      return null;
    }
  };
  const subject = read(() => text(input.subject, "Subject", 200, "subject"));
  const body = read(() => text(input.body, "Description", MAX_COMMENT, "body"));
  const category = typeof input.category === "string" && CLIENT_CATEGORIES.includes(input.category) ? input.category : null;
  if (!category) errors.category = "Choose a category";
  // Any priority is accepted; staff can change it afterwards.
  const priority = typeof input.priority === "string" && PRIORITIES.includes(input.priority) ? input.priority : null;
  if (!priority) errors.priority = "Choose a priority";

  let projectId: string | null = null;
  if (input.projectId != null && input.projectId !== "") {
    if (typeof input.projectId !== "string") errors.projectId = "Project is invalid";
    else {
      const ok = await db.project.count({
        where: { id: input.projectId, companyId: ctx.companyId, clients: { some: { clientId: ctx.clientId } } },
      });
      if (!ok) errors.projectId = "Project not found";
      else projectId = input.projectId;
    }
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);

  for (let attempt = 0; ; attempt++) {
    try {
      const t = await db.supportTicket.create({
        data: {
          companyId: ctx.companyId,
          clientId: ctx.clientId,
          projectId,
          number: await nextTicketNumber(ctx.companyId),
          subject: subject!,
          body: body!,
          category: category as E.TicketCategory,
          priority: priority as E.Priority,
          status: "Open",
          source: "client",
          createdById: ctx.userId,
        },
        select: { id: true, number: true },
      });
      return t;
    } catch (e) {
      if (isUniqueViolation(e) && attempt < 3) continue;
      throw e;
    }
  }
}

/** Client reply. A reply reopens a resolved / closed ticket and hands a "waiting on client" one back to staff. */
export async function addPortalComment(ctx: PortalContext, ticketId: string, input: { body?: unknown }) {
  const body = text(input.body, "Message", MAX_COMMENT, "body");
  const t = await portalTicket(ctx, ticketId);
  const next =
    t.status === "Resolved" || t.status === "Closed" ? "Open" : t.status === "WaitingOnClient" ? "InProgress" : null;
  const data: Record<string, unknown> = next ? { status: next } : { updatedAt: new Date() };
  if (next) stampStatus(data, t.status);
  await db.$transaction([
    db.ticketComment.create({ data: { ticketId, authorId: ctx.userId, body, isInternal: false } }),
    db.supportTicket.update({ where: { id: ticketId }, data }),
  ]);
}

/** The client confirms the issue is solved. */
export async function closePortalTicket(ctx: PortalContext, ticketId: string) {
  const t = await portalTicket(ctx, ticketId);
  if (t.status === "Closed") return;
  const data: Record<string, unknown> = { status: "Closed" };
  stampStatus(data, t.status);
  await db.supportTicket.update({ where: { id: ticketId }, data });
}
