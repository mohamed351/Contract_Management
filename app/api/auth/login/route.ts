import { safeNext } from "@/lib/auth/constants";
import { landingPath, loginWithPassword } from "@/lib/auth/login";

/** POST { login, password, next? } → 200 { redirect } | 4xx { error } */
export async function POST(request: Request) {
  // Same-origin only: a cross-site form must not be able to sign someone in.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { login?: unknown; password?: unknown; next?: unknown } | null;
  if (!body || typeof body.login !== "string" || typeof body.password !== "string") {
    return Response.json({ error: "Enter your username and password" }, { status: 400 });
  }
  const result = await loginWithPassword(body.login, body.password, request.headers.get("user-agent"));
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
  return Response.json({ redirect: landingPath(result.home, safeNext(typeof body.next === "string" ? body.next : null)) });
}
