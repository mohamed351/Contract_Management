import "server-only";
import { OWNER_ROLE_KEY, PERMISSION_KEYS } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { CrudError, ValidationError } from "../errors";
import type { CustomStore, DbClient } from "../types";
import { assertCanGrantPermissions } from "./access";

const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** Permission rows for the given keys (created on demand from the catalogue). */
async function permissionIds(tx: DbClient, keys: string[]) {
  const valid = keys.filter((k) => PERMISSION_KEYS.includes(k));
  for (const key of valid) await tx.permission.upsert({ where: { key }, update: {}, create: { key } });
  return (await tx.permission.findMany({ where: { key: { in: valid } }, select: { id: true } })).map((p) => p.id);
}

/**
 * Roles of a company with their permission keys (Role + RolePermission).
 * The owner role always has every permission and cannot be changed or deleted; system roles
 * cannot be deleted; roles still assigned to users cannot be deleted.
 */
export const roleStore: CustomStore = {
  async read(ctx, id) {
    const r = await db.role.findFirst({
      where: { id, companyId: ctx.companyId },
      select: { id: true, key: true, name: true, description: true, isSystem: true, createdAt: true, permissions: { select: { permission: { select: { key: true } } } } },
    });
    if (!r) return null;
    return {
      id: r.id,
      updatedAt: r.createdAt,
      key: r.key,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      permissions: r.key === OWNER_ROLE_KEY ? [...PERMISSION_KEYS] : r.permissions.map((p) => p.permission.key),
    };
  },

  async create(ctx, data) {
    const key = data.key as string;
    if (key === OWNER_ROLE_KEY) throw new ValidationError({ key: "This key is reserved" });
    if (await db.role.count({ where: { companyId: ctx.companyId, key } })) throw new ValidationError({ key: "Another role already uses this key" });
    const perms = (data.permissions as string[]) ?? [];
    assertCanGrantPermissions(ctx, perms);
    return db.$transaction(async (tx) => {
      const ids = await permissionIds(tx, perms);
      const role = await tx.role.create({
        data: {
          companyId: ctx.companyId,
          key,
          name: data.name as string,
          description: (data.description as string) ?? null,
          permissions: { create: ids.map((permissionId) => ({ permissionId })) },
        },
        select: { id: true },
      });
      return role.id;
    });
  },

  async update(ctx, id, data, existing) {
    const oldPerms = existing.permissions as string[];
    const newPerms = "permissions" in data ? (data.permissions as string[]) : oldPerms;
    const permsChanged = !same(oldPerms, newPerms);
    if (existing.key === OWNER_ROLE_KEY) {
      if (permsChanged) throw new ValidationError({ permissions: "The owner role always has every permission" });
      if (!ctx.isOwner) throw new CrudError(403, "Only a company owner can change the owner role");
    }
    assertCanGrantPermissions(ctx, newPerms.filter((p) => !oldPerms.includes(p)));

    await db.$transaction(async (tx) => {
      await tx.role.update({
        where: { id },
        data: {
          ...("name" in data ? { name: data.name as string } : {}),
          ...("description" in data ? { description: (data.description as string) ?? null } : {}),
        },
      });
      if (permsChanged && existing.key !== OWNER_ROLE_KEY) {
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        const ids = await permissionIds(tx, newPerms);
        if (ids.length) await tx.rolePermission.createMany({ data: ids.map((permissionId) => ({ roleId: id, permissionId })) });
      }
    });
  },

  async remove(ctx, id) {
    const r = await db.role.findFirst({
      where: { id, companyId: ctx.companyId },
      select: { isSystem: true, name: true, _count: { select: { userRoles: true } } },
    });
    if (!r) throw new CrudError(404, "Role not found");
    if (r.isSystem) throw new CrudError(409, `"${r.name}" is a built-in role and cannot be deleted`);
    if (r._count.userRoles) {
      throw new CrudError(409, `"${r.name}" is assigned to ${r._count.userRoles} user${r._count.userRoles === 1 ? "" : "s"}. Remove it from them first.`);
    }
    await db.role.delete({ where: { id } });
  },
};
