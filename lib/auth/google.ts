import "server-only";
import { createHash, randomBytes } from "node:crypto";

/**
 * Google sign-in (OpenID Connect, authorization-code flow with PKCE).
 *
 * The ID token comes straight from Google's token endpoint over TLS in exchange for our
 * client secret, so per OIDC Core §3.1.3.7 its signature does not need separate
 * verification; the issuer, audience, expiry and email_verified claims are still checked.
 */
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export function googleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export const isGoogleEnabled = () => googleConfig() !== null;

export function redirectUri(origin: string) {
  return `${process.env.APP_URL?.replace(/\/$/, "") || origin}/api/auth/google/callback`;
}

export function startGoogle(origin: string) {
  const cfg = googleConfig();
  if (!cfg) throw new Error("Google sign-in is not configured");
  const state = randomBytes(16).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), state, verifier };
}

export async function finishGoogle(origin: string, code: string, verifier: string) {
  const cfg = googleConfig();
  if (!cfg) throw new Error("Google sign-in is not configured");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google token exchange failed (${res.status})`);
  const { id_token } = (await res.json()) as { id_token?: string };
  if (!id_token) throw new Error("Google did not return an ID token");

  const claims = JSON.parse(Buffer.from(id_token.split(".")[1] ?? "", "base64url").toString("utf8")) as {
    iss?: string; aud?: string; exp?: number; sub?: string; email?: string; email_verified?: boolean; name?: string; picture?: string;
  };
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") throw new Error("Invalid token issuer");
  if (claims.aud !== cfg.clientId) throw new Error("Invalid token audience");
  if (!claims.exp || claims.exp * 1000 < Date.now()) throw new Error("Token expired");
  if (!claims.sub || !claims.email) throw new Error("Token has no email");
  if (claims.email_verified !== true) throw new Error("Your Google email address is not verified");
  return { sub: claims.sub, email: claims.email, name: claims.name, picture: claims.picture };
}
