"use client";
import { createContext, use, type ReactNode } from "react";

/**
 * The signed-in user's permission keys for client components (hide buttons the user
 * cannot use). The server enforces the same permissions on every request — this is
 * presentation only.
 *
 * The layout passes an un-awaited promise; consumers unwrap it with use() inside
 * their own <Suspense>, so the layout itself never blocks on the session.
 */
const PermissionsContext = createContext<Promise<readonly string[]> | null>(null);

export function PermissionsProvider({ permissions, children }: { permissions: Promise<readonly string[]>; children: ReactNode }) {
  return <PermissionsContext value={permissions}>{children}</PermissionsContext>;
}

/** True when the user has `key` ("" or undefined = always). Suspends until the session is known. */
export function useCan(key: string | undefined): boolean {
  const promise = use(PermissionsContext);
  if (!key || !promise) return true;
  const perms = use(promise);
  return perms.includes("*") || perms.includes(key);
}
