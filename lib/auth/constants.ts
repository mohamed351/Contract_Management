/** Shared by proxy.ts (no DB access there) and the session code. */
export const SESSION_COOKIE = "ac_session";
/** Short-lived cookie holding OAuth state + PKCE verifier during Google sign-in. */
export const OAUTH_COOKIE = "ac_oauth";
export const SESSION_DAYS = 30;

/** Only same-site relative paths are accepted as a post-login destination. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next.startsWith("/login") || next.startsWith("/api/auth")) return "/";
  return next;
}
