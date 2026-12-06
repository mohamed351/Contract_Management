import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { readSession } from "@/lib/auth/session";
import { db } from "@/lib/db";

/**
 * Client-portal context: the signed-in client user and the client they represent.
 * Every portal query is filtered by BOTH companyId and clientId from here — never from
 * the request — so a client user can only ever see their own client's data.
 */
export interface PortalContext {
  companyId: string;
  companyName: string;
  clientId: string;
  clientName: string;
  userId: string;
  sessionId: string;
  userName: string;
  email: string;
}

export class PortalAccessError extends Error {
  constructor(message: string, public staff = false) {
    super(message);
  }
}

export const getPortalContext = cache(async (): Promise<PortalContext> => {
  const session = await readSession();
  if (!session) throw new PortalAccessError("Sign in required");
  if (!session.clientId || !session.companyId) throw new PortalAccessError("The portal is for client users", true);

  // The assignment must still be active (staff can revoke access at any time).
  const access = await db.clientAssignment.findFirst({
    where: {
      companyId: session.companyId,
      clientId: session.clientId,
      userId: session.userId,
      status: "Active",
      client: { isActive: true },
    },
    select: { company: { select: { name: true } }, client: { select: { name: true } } },
  });
  if (!access) throw new PortalAccessError("Your portal access has ended");

  return {
    companyId: session.companyId,
    companyName: access.company.name,
    clientId: session.clientId,
    clientName: access.client.name,
    userId: session.userId,
    sessionId: session.id,
    userName: session.user.name || session.user.username || session.user.email,
    email: session.user.email,
  };
});

/** For portal pages: sends staff to the app and everyone else without access to sign in. */
export async function requirePortalContext(): Promise<PortalContext> {
  try {
    return await getPortalContext();
  } catch (e) {
    if (e instanceof PortalAccessError) redirect(e.staff ? "/" : "/login?next=%2Fportal");
    throw e;
  }
}

/** Contracts still being prepared internally are not shown to the client. */
export const CLIENT_CONTRACT_STATUSES = ["Sent", "Signed", "Active", "Expired", "Terminated"] as const;
/** Requirements the client can see (drafts stay internal). */
export const CLIENT_REQUIREMENT_STATUSES = ["Approved", "InProgress", "Implemented", "UnderVerification", "Verified", "Rejected", "ChangeRequested"] as const;

/** Prisma filters for "this client's" rows. */
export const clientScope = {
  projects: (ctx: PortalContext) => ({ companyId: ctx.companyId, clients: { some: { clientId: ctx.clientId } } }),
  contracts: (ctx: PortalContext) => ({
    companyId: ctx.companyId,
    clientId: ctx.clientId,
    status: { in: [...CLIENT_CONTRACT_STATUSES] },
  }),
  tickets: (ctx: PortalContext) => ({ companyId: ctx.companyId, clientId: ctx.clientId }),
};
