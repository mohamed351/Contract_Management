import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";
import { OWNER_ROLE_KEY } from "@/lib/auth/permissions";
import { readSession } from "@/lib/auth/session";

export interface TenantContext {
  companyId: string;
  companyName: string;
  userId: string;
  /** Current sign-in session (e.g. kept when the user changes their own password). */
  sessionId: string;
  /** CompanyMember id of the signed-in user in this company. */
  memberId: string;
  userName: string;
  email: string;
  roleNames: string[];
  /** Has the "owner" role (implies every permission). */
  isOwner: boolean;
  /** Permission keys granted to the current user in this company ("*" = all). */
  permissions: ReadonlySet<string>;
}

export class UnauthorizedError extends Error {
  status = 401 as const;
  /** The caller is signed in as a client-portal user (staff areas send them to /portal). */
  portal = false;
}

class PortalSessionError extends UnauthorizedError {
  portal = true;
  constructor() {
    super("This area is for staff. Client users use the portal.");
  }
}

/**
 * Resolves who is calling and for which tenant:
 *   session cookie → Session (active company) → CompanyMember (Active) → UserRole → RolePermission.
 * Throws UnauthorizedError when there is no valid session or the membership is gone/disabled,
 * so no tenant data is ever served without one. Cached per request.
 */
export const getTenantContext = cache(async (): Promise<TenantContext> => {
  const session = await readSession();
  if (!session) throw new UnauthorizedError("Sign in required");
  if (!session.companyId) throw new UnauthorizedError("No company selected");
  // Client-portal sessions never get staff data, even if the person is also a member elsewhere.
  if (session.clientId) throw new PortalSessionError();

  const member = await db.companyMember.findUnique({
    where: { companyId_userId: { companyId: session.companyId, userId: session.userId } },
    select: {
      id: true,
      status: true,
      company: { select: { id: true, name: true, status: true } },
      roles: {
        select: {
          role: { select: { key: true, name: true, permissions: { select: { permission: { select: { key: true } } } } } },
        },
      },
    },
  });
  if (!member || member.status !== "Active" || member.company.status === "Suspended" || member.company.status === "Cancelled") {
    throw new UnauthorizedError("Your access to this company has ended");
  }

  const roles = member.roles.map((r) => r.role);
  const isOwner = roles.some((r) => r.key === OWNER_ROLE_KEY);
  const permissions = new Set<string>(isOwner ? ["*"] : roles.flatMap((r) => r.permissions.map((p) => p.permission.key)));

  return {
    companyId: member.company.id,
    companyName: member.company.name,
    userId: session.userId,
    sessionId: session.id,
    memberId: member.id,
    userName: session.user.name || session.user.username || session.user.email,
    email: session.user.email,
    roleNames: roles.map((r) => r.name),
    isOwner,
    permissions,
  };
});

/** For Server Components: like getTenantContext, but sends the visitor to the sign-in page. */
export async function requireTenantContext(next?: string): Promise<TenantContext> {
  try {
    return await getTenantContext();
  } catch (e) {
    if (e instanceof UnauthorizedError) redirect(e.portal ? "/portal" : `/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
    throw e;
  }
}

/** An empty key means "any signed-in member". */
export function hasPermission(ctx: Pick<TenantContext, "permissions">, key: string) {
  return !key || ctx.permissions.has("*") || ctx.permissions.has(key);
}
