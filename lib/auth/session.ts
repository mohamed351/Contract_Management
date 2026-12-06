import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";
import { db } from "@/lib/db";
import { SESSION_COOKIE, SESSION_DAYS } from "./constants";

const sha256 = (s: string) => createHash("sha256").update(s).digest("base64url");

export interface SessionInfo {
  id: string;
  userId: string;
  companyId: string | null;
  /** Client-portal session: the client the user represents. */
  clientId: string | null;
  user: { id: string; name: string | null; email: string; username: string | null; image: string | null; isPlatformAdmin: boolean };
}

/**
 * Starts a session: random token in an httpOnly cookie, only its hash in the DB.
 * Call from a Route Handler or Server Action (it sets a cookie).
 */
export async function createSession(opts: {
  userId: string;
  companyId: string;
  /** Portal session for this client (ClientAssignment). */
  clientId?: string | null;
  method: "password" | "google";
  userAgent?: string | null;
}) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.session.create({
    data: {
      sessionToken: sha256(token),
      userId: opts.userId,
      companyId: opts.companyId,
      clientId: opts.clientId ?? null,
      method: opts.method,
      userAgent: opts.userAgent?.slice(0, 300) ?? null,
      expires,
    },
  });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

/** Current session (once per request), or null. Expired sessions are removed. */
export const readSession = cache(async (): Promise<SessionInfo | null> => {
  // Request-time work (session lookup, expiry vs. the clock): never part of a prerender.
  await connection();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const s = await db.session.findUnique({
    where: { sessionToken: sha256(token) },
    select: {
      id: true,
      userId: true,
      companyId: true,
      clientId: true,
      expires: true,
      user: { select: { id: true, name: true, email: true, username: true, image: true, isPlatformAdmin: true } },
    },
  });
  if (!s) return null;
  if (s.expires < new Date()) {
    await db.session.delete({ where: { id: s.id } }).catch(() => {});
    return null;
  }
  return { id: s.id, userId: s.userId, companyId: s.companyId, clientId: s.clientId, user: s.user };
});

/** Ends the current session (DB row + cookie). */
export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { sessionToken: sha256(token) } });
  jar.delete(SESSION_COOKIE);
}
