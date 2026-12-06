import "server-only";
import { db } from "@/lib/db";
import { verifyPassword } from "./password";
import { createSession } from "./session";

export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

/** `home` = where the user lands: "/" for staff, "/portal" for client users. */
export type LoginResult = { ok: true; home: "staff" | "portal" } | { ok: false; message: string; status: number };

const INVALID: LoginResult = { ok: false, status: 401, message: "Invalid username or password" };
const ACTIVE_COMPANY = { status: { in: ["Active", "Trial"] as ("Active" | "Trial")[] } };

/** Staff access: an Active or Invited membership (an invitation is accepted by signing in). */
async function pickMembership(userId: string) {
  return db.companyMember.findFirst({
    where: { userId, status: { in: ["Active", "Invited"] }, company: ACTIVE_COMPANY },
    orderBy: { joinedAt: "asc" },
    select: { id: true, companyId: true, status: true },
  });
}

/** Client-portal access: an Active or Invited assignment to an active client. */
async function pickClientAccess(userId: string) {
  return db.clientAssignment.findFirst({
    where: { userId, status: { in: ["Active", "Invited"] }, client: { isActive: true }, company: ACTIVE_COMPANY },
    orderBy: { invitedAt: "asc" },
    select: { id: true, companyId: true, clientId: true, status: true },
  });
}

/**
 * Opens a session. Staff (company members) get the full app; people who are only client
 * contacts get a portal session bound to their client. Staff access wins when a person has both.
 */
async function start(userId: string, method: "password" | "google", userAgent: string | null): Promise<LoginResult> {
  const membership = await pickMembership(userId);
  const access = membership ? null : await pickClientAccess(userId);
  if (!membership && !access) {
    return { ok: false, status: 403, message: "Your account has no active access. Ask your administrator." };
  }
  if (membership?.status === "Invited") {
    await db.companyMember.update({ where: { id: membership.id }, data: { status: "Active" } });
  }
  if (access?.status === "Invited") {
    await db.clientAssignment.update({ where: { id: access.id }, data: { status: "Active", acceptedAt: new Date() } });
  }
  await db.user.update({ where: { id: userId }, data: { lastLoginAt: new Date(), failedLogins: 0, lockedUntil: null } });
  await createSession({
    userId,
    companyId: (membership ?? access)!.companyId,
    clientId: access?.clientId ?? null,
    method,
    userAgent,
  });
  return { ok: true, home: membership ? "staff" : "portal" };
}

/** Post-login destination: client users always go to the portal; `next` only within their area. */
export function landingPath(home: "staff" | "portal", next: string) {
  if (home === "portal") return next.startsWith("/portal") ? next : "/portal";
  return next.startsWith("/portal") ? "/" : next;
}

/** Username (or email) + password. Locks the account for a while after repeated failures. */
export async function loginWithPassword(login: string, password: string, userAgent: string | null): Promise<LoginResult> {
  const key = login.trim().toLowerCase();
  if (!key || !password || key.length > 200 || password.length > 200) return INVALID;

  const user = await db.user.findFirst({
    where: key.includes("@") ? { email: key } : { username: key },
    select: { id: true, passwordHash: true, failedLogins: true, lockedUntil: true },
  });

  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    await verifyPassword(password, null); // keep timing uniform
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
    return { ok: false, status: 429, message: `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` };
  }

  const valid = await verifyPassword(password, user?.passwordHash);
  if (!user || !valid) {
    if (user) {
      const failed = user.failedLogins + 1;
      await db.user.update({
        where: { id: user.id },
        data: failed >= MAX_FAILED_LOGINS
          ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) }
          : { failedLogins: failed },
      });
    }
    return INVALID;
  }
  return start(user.id, "password", userAgent);
}

/**
 * Google: only people who already have an account (added by an administrator) can sign
 * in — signing in with Google never creates a user. The Google account is linked on first use.
 */
export async function loginWithGoogle(
  profile: { sub: string; email: string; name?: string; picture?: string },
  userAgent: string | null,
): Promise<LoginResult> {
  const email = profile.email.toLowerCase();
  const linked = await db.account.findUnique({
    where: { provider_providerAccountId: { provider: "google", providerAccountId: profile.sub } },
    select: { userId: true },
  });
  const user = linked
    ? await db.user.findUnique({ where: { id: linked.userId }, select: { id: true, name: true, image: true } })
    : await db.user.findUnique({ where: { email }, select: { id: true, name: true, image: true } });
  if (!user) {
    return { ok: false, status: 403, message: `No account for ${email}. Ask your administrator to add you.` };
  }
  if (!linked) {
    await db.account.create({
      data: { userId: user.id, type: "oidc", provider: "google", providerAccountId: profile.sub },
    });
  }
  await db.user.update({
    where: { id: user.id },
    data: { emailVerified: new Date(), name: user.name ?? profile.name ?? null, image: user.image ?? profile.picture ?? null },
  });
  return start(user.id, "google", userAgent);
}
