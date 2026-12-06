import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { OAUTH_COOKIE, safeNext } from "@/lib/auth/constants";
import { isGoogleEnabled, startGoogle } from "@/lib/auth/google";

/** GET /api/auth/google?next=/projects → redirect to Google's consent screen. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!isGoogleEnabled()) {
    return NextResponse.redirect(new URL("/login?error=" + encodeURIComponent("Google sign-in is not configured"), url), 303);
  }
  const { url: target, state, verifier } = startGoogle(url.origin);
  // state + PKCE verifier + destination, for the callback (10 minutes, httpOnly).
  (await cookies()).set(OAUTH_COOKIE, JSON.stringify({ state, verifier, next: safeNext(url.searchParams.get("next")) }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: 600,
  });
  return NextResponse.redirect(target, 303);
}
