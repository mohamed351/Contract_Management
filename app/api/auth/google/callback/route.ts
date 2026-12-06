import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { OAUTH_COOKIE, safeNext } from "@/lib/auth/constants";
import { finishGoogle } from "@/lib/auth/google";
import { landingPath, loginWithGoogle } from "@/lib/auth/login";

/** Google redirects back here with ?code&state. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const fail = (message: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(message)}`, url), 303);

  const jar = await cookies();
  const raw = jar.get(OAUTH_COOKIE)?.value;
  jar.delete({ name: OAUTH_COOKIE, path: "/api/auth/google" });

  if (url.searchParams.get("error")) return fail("Google sign-in was cancelled");
  let saved: { state?: string; verifier?: string; next?: string } = {};
  try {
    saved = raw ? JSON.parse(raw) : {};
  } catch {}
  const code = url.searchParams.get("code");
  if (!code || !saved.state || !saved.verifier || saved.state !== url.searchParams.get("state")) {
    return fail("Sign-in expired. Please try again.");
  }

  let home: "staff" | "portal";
  try {
    const profile = await finishGoogle(url.origin, code, saved.verifier);
    const result = await loginWithGoogle(profile, request.headers.get("user-agent"));
    if (!result.ok) return fail(result.message);
    home = result.home;
  } catch (e) {
    console.error("[auth] google", e);
    return fail((e as Error).message || "Google sign-in failed");
  }
  return NextResponse.redirect(new URL(landingPath(home, safeNext(saved.next)), url), 303);
}
