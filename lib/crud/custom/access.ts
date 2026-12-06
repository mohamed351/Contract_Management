import "server-only";
import { OWNER_ROLE_KEY } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import type { TenantContext } from "@/lib/tenant";
import { CrudError, ValidationError } from "../errors";

/**
 * No privilege escalation: a user can only hand out what they have themselves.
 * Owners can grant anything; others cannot grant the owner role or any permission they lack.
 */
export function assertCanGrantPermissions(ctx: TenantContext, keys: string[]) {
  if (ctx.isOwner || ctx.permissions.has("*")) return;
  const missing = keys.filter((k) => !ctx.permissions.has(k));
  if (missing.length) throw new CrudError(403, `You cannot grant permissions you do not have: ${missing.join(", ")}`);
}

export async function assertCanGrantRoles(ctx: TenantContext, roleIds: string[]) {
  if (!roleIds.length || ctx.isOwner) return;
  const roles = await db.role.findMany({
    where: { id: { in: roleIds }, companyId: ctx.companyId },
    select: { key: true, name: true, permissions: { select: { permission: { select: { key: true } } } } },
  });
  if (roles.some((r) => r.key === OWNER_ROLE_KEY)) throw new CrudError(403, "Only a company owner can assign the owner role");
  assertCanGrantPermissions(ctx, roles.flatMap((r) => r.permissions.map((p) => p.permission.key)));
}

/** Throws unless another active member keeps the owner role (so the company is never left without one). */
export async function assertAnotherOwner(companyId: string, exceptMemberId: string, field = "roleIds") {
  const others = await db.companyMember.count({
    where: { companyId, status: "Active", id: { not: exceptMemberId }, roles: { some: { role: { key: OWNER_ROLE_KEY } } } },
  });
  if (others === 0) throw new ValidationError({ [field]: "The company must keep at least one active owner" });
}
