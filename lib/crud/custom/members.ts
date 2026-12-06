import "server-only";
import { hashPassword } from "@/lib/auth/password";
import { OWNER_ROLE_KEY } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { CrudError, ValidationError } from "../errors";
import type { CustomStore, Data } from "../types";
import { assertAnotherOwner, assertCanGrantRoles } from "./access";

/** Account fields live on User, which may be shared with other companies. */
const ACCOUNT_FIELDS = ["name", "email", "username", "password"] as const;

const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

async function isOwnerMember(memberId: string) {
  return (await db.userRole.count({ where: { companyMemberId: memberId, role: { key: OWNER_ROLE_KEY } } })) > 0;
}

async function assertUniqueLogin(data: Data, exceptUserId: string | null) {
  const errors: Record<string, string> = {};
  if (typeof data.username === "string") {
    const taken = await db.user.count({ where: { username: data.username, ...(exceptUserId ? { id: { not: exceptUserId } } : {}) } });
    if (taken) errors.username = "This username is already taken";
  }
  if (exceptUserId && typeof data.email === "string") {
    const taken = await db.user.count({ where: { email: data.email, id: { not: exceptUserId } } });
    if (taken) errors.email = "Another account already uses this email";
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
}

/**
 * Users of a company = CompanyMember (status, title, roles) + User (name, email, sign-in).
 * Guards: no self-lockout, no privilege escalation, the company keeps an active owner, and
 * one company's admin cannot change sign-in details of a person who also belongs elsewhere.
 */
export const memberStore: CustomStore = {
  async read(ctx, id) {
    const m = await db.companyMember.findFirst({
      where: { id, companyId: ctx.companyId },
      select: {
        id: true,
        title: true,
        status: true,
        user: { select: { id: true, name: true, email: true, username: true, updatedAt: true } },
        roles: { select: { roleId: true } },
      },
    });
    if (!m) return null;
    return {
      id: m.id,
      updatedAt: m.user.updatedAt,
      userId: m.user.id,
      name: m.user.name,
      email: m.user.email,
      username: m.user.username,
      title: m.title,
      status: m.status,
      roleIds: m.roles.map((r) => r.roleId),
    };
  },

  async create(ctx, data) {
    const roleIds = (data.roleIds as string[]) ?? [];
    await assertCanGrantRoles(ctx, roleIds);

    const email = data.email as string;
    const user = await db.user.findUnique({ where: { email }, select: { id: true, username: true } });
    if (user) {
      const already = await db.companyMember.count({ where: { companyId: ctx.companyId, userId: user.id } });
      if (already) throw new ValidationError({ email: "This person is already a user of this company" });
      // An existing account keeps its own sign-in details.
      const errors: Record<string, string> = {};
      if (data.password) errors.password = "This person already has an account — leave the password empty; they sign in with their own.";
      if (data.username && data.username !== user.username) errors.username = "This person already has an account — leave the username empty.";
      if (Object.keys(errors).length) throw new ValidationError(errors);
    } else {
      await assertUniqueLogin(data, null);
    }

    const passwordHash = typeof data.password === "string" ? await hashPassword(data.password) : null;
    return db.$transaction(async (tx) => {
      const userId =
        user?.id ??
        (await tx.user.create({
          data: { email, name: data.name as string, username: (data.username as string) ?? null, passwordHash },
          select: { id: true },
        })).id;
      const member = await tx.companyMember.create({
        data: {
          companyId: ctx.companyId,
          userId,
          title: (data.title as string) ?? null,
          status: data.status as "Active" | "Invited" | "Disabled",
          roles: { create: roleIds.map((roleId) => ({ roleId })) },
        },
        select: { id: true },
      });
      return member.id;
    });
  },

  async update(ctx, id, data, existing) {
    const self = id === ctx.memberId;
    const userId = existing.userId as string;
    const oldRoles = existing.roleIds as string[];
    const newRoles = "roleIds" in data ? (data.roleIds as string[]) : oldRoles;
    const rolesChanged = !same(oldRoles, newRoles);
    const statusChanged = "status" in data && data.status !== existing.status;

    if (self && statusChanged) throw new ValidationError({ status: "You cannot change your own status" });
    if (self && rolesChanged) throw new ValidationError({ roleIds: "You cannot change your own roles" });

    const targetIsOwner = await isOwnerMember(id);
    if (targetIsOwner && !ctx.isOwner) throw new CrudError(403, "Only a company owner can change an owner's account");
    await assertCanGrantRoles(ctx, newRoles.filter((r) => !oldRoles.includes(r)));

    if (targetIsOwner && (statusChanged || rolesChanged)) {
      const stillOwner =
        (data.status ?? existing.status) === "Active" &&
        (await db.role.count({ where: { id: { in: newRoles }, companyId: ctx.companyId, key: OWNER_ROLE_KEY } })) > 0;
      if (!stillOwner) await assertAnotherOwner(ctx.companyId, id, statusChanged ? "status" : "roleIds");
    }

    // Sign-in details are shared across companies; only change them for single-company users.
    const accountChanges = ACCOUNT_FIELDS.filter((f) => f in data && (f === "password" || data[f] !== existing[f]));
    if (accountChanges.length) {
      const elsewhere = await db.companyMember.count({ where: { userId, companyId: { not: ctx.companyId } } });
      if (elsewhere && !self) {
        throw new ValidationError(
          Object.fromEntries(accountChanges.map((f) => [f, "This person also belongs to another company; only they can change this."])),
        );
      }
      await assertUniqueLogin(data, userId);
    }

    const passwordHash = typeof data.password === "string" ? await hashPassword(data.password) : undefined;
    const currentSessionId = ctx.sessionId;

    await db.$transaction(async (tx) => {
      if (accountChanges.length) {
        await tx.user.update({
          where: { id: userId },
          data: {
            ...("name" in data ? { name: data.name as string } : {}),
            ...("email" in data ? { email: data.email as string } : {}),
            ...("username" in data ? { username: (data.username as string) ?? null } : {}),
            ...(passwordHash ? { passwordHash, failedLogins: 0, lockedUntil: null } : {}),
          },
        });
      } else {
        await tx.user.update({ where: { id: userId }, data: { updatedAt: new Date() } });
      }
      await tx.companyMember.update({
        where: { id },
        data: {
          ...("title" in data ? { title: (data.title as string) ?? null } : {}),
          ...("status" in data ? { status: data.status as "Active" | "Invited" | "Disabled" } : {}),
        },
      });
      if (rolesChanged) {
        await tx.userRole.deleteMany({ where: { companyMemberId: id } });
        if (newRoles.length) await tx.userRole.createMany({ data: newRoles.map((roleId) => ({ companyMemberId: id, roleId })) });
      }
      // A new password signs the user out everywhere (except the session making the change).
      if (passwordHash) await tx.session.deleteMany({ where: { userId, ...(currentSessionId ? { id: { not: currentSessionId } } : {}) } });
      if (data.status === "Disabled") await tx.session.deleteMany({ where: { userId, companyId: ctx.companyId } });
    });
  },

  async remove(ctx, id) {
    if (id === ctx.memberId) throw new CrudError(400, "You cannot remove yourself");
    const m = await db.companyMember.findFirst({
      where: { id, companyId: ctx.companyId },
      select: { userId: true, _count: { select: { projects: true, taskAssignments: true } } },
    });
    if (!m) throw new CrudError(404, "User not found");
    if (await isOwnerMember(id)) {
      if (!ctx.isOwner) throw new CrudError(403, "Only a company owner can remove an owner");
      try {
        await assertAnotherOwner(ctx.companyId, id);
      } catch {
        throw new CrudError(409, "The company must keep at least one active owner");
      }
    }
    if (m._count.projects + m._count.taskAssignments > 0) {
      throw new CrudError(409, "This user has project or task assignments. Set their status to Disabled instead.");
    }
    await db.$transaction([
      db.session.deleteMany({ where: { userId: m.userId, companyId: ctx.companyId } }),
      db.companyMember.delete({ where: { id } }),
    ]);
  },
};
