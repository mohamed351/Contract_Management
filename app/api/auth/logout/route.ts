import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth/session";

/** POST (form or fetch) → ends the session and returns to the sign-in page. */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  }
  await destroySession();
  return NextResponse.redirect(new URL("/login?signedOut=1", request.url), 303);
}
