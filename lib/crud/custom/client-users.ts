import "server-only";
import { hashPassword } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { CrudError, ValidationError } from "../errors";
import type { CustomStore, Data } from "../types";

type AssignmentStatus = "Invited" | "Active" | "Revoked";
const ACCOUNT_FIELDS = ["name", "email", "username", "password"] as const;

async function assertUniqueLogin(data: Data, exceptUserId: string | null) {
  const errors: Record<string, string> = {};
  if (typeof data.username === "string") {
    const taken = await db.user.count({ where: { username: data.username, ...(exceptUserId ? { id: { not: exceptUserId } } : {}) } });
    if (taken) errors.username = "This username is already taken";
  }
  if (typeof data.email === "string") {
    const taken = await db.user.count({ where: { email: data.email, ...(exceptUserId ? { id: { not: exceptUserId } } : {}) } });
    if (taken) errors.email = "Another account already uses this email";
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
}

/** The account is only this company's portal user (no staff membership, no other company) — so we may edit it. */
async function ownsAccount(companyId: string, userId: string) {
  const [members, elsewhere] = await Promise.all([
    db.companyMember.count({ where: { userId } }),
    db.clientAssignment.count({ where: { userId, companyId: { not: companyId } } }),
  ]);
  return members === 0 && elsewhere === 0;
}

/**
 * Client-portal users = ClientAssignment (client, status) + User (name, email, sign-in).
 * A person who already has an account (staff, or a contact elsewhere) keeps their own sign-in details.
 */
export const clientUserStore: CustomStore = {
  async read(ctx, id) {
    const a = await db.clientAssignment.findFirst({
      where: { id, companyId: ctx.companyId },
      select: {
        id: true,
        clientId: true,
        invitedEmail: true,
        status: true,
        invitedAt: true,
        user: { select: { id: true, name: true, username: true, updatedAt: true } },
      },
    });
    if (!a) return null;
    return {
      id: a.id,
      updatedAt: a.user?.updatedAt ?? a.invitedAt,
      userId: a.user?.id ?? null,
      clientId: a.clientId,
      name: a.user?.name ?? null,
      email: a.invitedEmail,
      username: a.user?.username ?? null,
      status: a.status,
    };
  },

  async create(ctx, data) {
    const email = data.email as string;
    const clientId = data.clientId as string;
    const dup = await db.clientAssignment.count({ where: { clientId, invitedEmail: email } });
    if (dup) throw new ValidationError({ email: "This person is already a portal user of this client" });

    const user = await db.user.findUnique({ where: { email }, select: { id: true, username: true } });
    if (user) {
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
      const a = await tx.clientAssignment.create({
        data: {
          companyId: ctx.companyId,
          clientId,
          userId,
          invitedEmail: email,
          status: data.status as AssignmentStatus,
          acceptedAt: data.status === "Active" ? new Date() : null,
        },
        select: { id: true },
      });
      return a.id;
    });
  },

  async update(ctx, id, data, existing) {
    const userId = existing.userId as string | null;
    const clientId = existing.clientId as string;
    const accountChanges = ACCOUNT_FIELDS.filter((f) => f in data && (f === "password" || data[f] !== existing[f]));

    if (!userId) {
      // A pending invitation without an account yet: link the existing account for the email, or create one.
      const email = (data.email ?? existing.email) as string;
      if ("email" in data && data.email !== existing.email) {
        const dup = await db.clientAssignment.count({ where: { clientId, invitedEmail: email, id: { not: id } } });
        if (dup) throw new ValidationError({ email: "This person is already a portal user of this client" });
      }
      const found = await db.user.findUnique({ where: { email }, select: { id: true } });
      if (found) {
        if (data.password || data.username) {
          throw new ValidationError({ [data.password ? "password" : "username"]: "This person already has an account — leave it empty; they sign in with their own." });
        }
      } else {
        await assertUniqueLogin({ username: data.username }, null);
      }
      const passwordHash = typeof data.password === "string" ? await hashPassword(data.password) : null;
      await db.$transaction(async (tx) => {
        const uid =
          found?.id ??
          (await tx.user.create({
            data: { email, name: ((data.name ?? existing.name) as string) ?? null, username: (data.username as string) ?? null, passwordHash },
            select: { id: true },
          })).id;
        await tx.clientAssignment.update({
          where: { id },
          data: {
            userId: uid,
            invitedEmail: email,
            ...("status" in data ? { status: data.status as AssignmentStatus } : {}),
            ...(data.status === "Active" && existing.status !== "Active" ? { acceptedAt: new Date() } : {}),
          },
        });
      });
      return;
    }

    if (accountChanges.length) {
      if (!userId || !(await ownsAccount(ctx.companyId, userId))) {
        throw new ValidationError(
          Object.fromEntries(accountChanges.map((f) => [f, "This person's account is also used elsewhere; only they can change this."])),
        );
      }
      await assertUniqueLogin(data, userId);
      if ("email" in data && data.email !== existing.email) {
        const dup = await db.clientAssignment.count({ where: { clientId, invitedEmail: data.email as string, id: { not: id } } });
        if (dup) throw new ValidationError({ email: "This person is already a portal user of this client" });
      }
    }

    const passwordHash = typeof data.password === "string" ? await hashPassword(data.password) : undefined;
    await db.$transaction(async (tx) => {
      if (userId) {
        await tx.user.update({
          where: { id: userId },
          data: accountChanges.length
            ? {
                ...("name" in data ? { name: data.name as string } : {}),
                ...("email" in data ? { email: data.email as string } : {}),
                ...("username" in data ? { username: (data.username as string) ?? null } : {}),
                ...(passwordHash ? { passwordHash, failedLogins: 0, lockedUntil: null } : {}),
              }
            : { updatedAt: new Date() },
        });
      }
      await tx.clientAssignment.update({
        where: { id },
        data: {
          ...("email" in data ? { invitedEmail: data.email as string } : {}),
          ...("status" in data ? { status: data.status as AssignmentStatus } : {}),
          ...(data.status === "Active" && existing.status !== "Active" ? { acceptedAt: new Date() } : {}),
        },
      });
      if (userId && (passwordHash || data.status === "Revoked")) {
        // Sign them out of this client's portal (a new password: everywhere).
        await tx.session.deleteMany({ where: { userId, ...(passwordHash ? {} : { clientId }) } });
      }
    });
  },

  async remove(ctx, id) {
    const a = await db.clientAssignment.findFirst({ where: { id, companyId: ctx.companyId }, select: { userId: true, clientId: true } });
    if (!a) throw new CrudError(404, "Portal user not found");
    await db.$transaction([
      ...(a.userId ? [db.session.deleteMany({ where: { userId: a.userId, clientId: a.clientId } })] : []),
      db.clientAssignment.delete({ where: { id } }),
    ]);
  },
};
