import "server-only";
import { db } from "@/lib/db";
import type { Data, ModelHooks } from "../types";

/** Next TCK-#### number of the tenant. */
export async function nextTicketNumber(companyId: string) {
  const last = await db.supportTicket.findFirst({
    where: { companyId, number: { startsWith: "TCK-" } },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  const n = last ? parseInt(last.number.slice(4), 10) || 0 : 0;
  return `TCK-${String(n + 1).padStart(4, "0")}`;
}

/** resolvedAt / closedAt follow the status. Shared by the staff form and the portal. */
export function stampStatus(data: Data, previous: string | null) {
  const status = data.status as string | undefined;
  if (!status || status === previous) return;
  const now = new Date();
  if (status === "Resolved") data.resolvedAt = now;
  if (status === "Closed") {
    data.closedAt = now;
    if (previous !== "Resolved") data.resolvedAt = now;
  }
  if (status !== "Resolved" && status !== "Closed") {
    data.resolvedAt = null;
    data.closedAt = null;
  }
  if (status === "Resolved") data.closedAt = null;
}

/** Staff-side ticket rules (the project ↔ client check is the form's dependsOn cascade). */
export const ticketHooks: ModelHooks = {
  async beforeWrite(ctx, data, existing) {
    if (!existing) {
      data.createdById = ctx.userId;
      data.source = "staff";
    }
    stampStatus(data, (existing?.status as string | undefined) ?? null);
  },
};
