import { env } from "cloudflare:workers";
import { AuthError, createSession, readCookie, readGoogleIdToken, safeReturnPath, sessionCookie, signInPath } from "../../../../../lib/auth.mjs";

const COOKIE = "__Host-ff_oauth";
const clearOauth = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

function back(origin: string, returnTo: string, error: string) {
  const headers = new Headers({ Location: new URL(signInPath(returnTo) + "&error=" + error, origin).toString(), "Cache-Control": "private, no-store" });
  headers.append("Set-Cookie", clearOauth);
  return new Response(null, { status: 302, headers });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  let saved: { state?: string; verifier?: string; returnTo?: string } = {};
  try { saved = JSON.parse(decodeURIComponent(readCookie(request.headers.get("cookie"), COOKIE) || "")); } catch { /* handled below */ }
  const returnTo = safeReturnPath(saved.returnTo);
  const code = url.searchParams.get("code");
  if (!code || !saved.state || !saved.verifier || url.searchParams.get("state") !== saved.state) return back(url.origin, returnTo, "google_failed");
  if (!env.DB || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return back(url.origin, returnTo, "google_unavailable");
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${url.origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
        code_verifier: saved.verifier,
      }),
    });
    if (!res.ok) throw new AuthError("token exchange failed", 401);
    const { id_token } = (await res.json()) as { id_token?: string };
    const { email, name } = readGoogleIdToken(id_token, env.GOOGLE_CLIENT_ID);
    const { token } = await createSession(env.DB, email, name);
    const headers = new Headers({ Location: new URL(returnTo, url.origin).toString(), "Cache-Control": "private, no-store" });
    headers.append("Set-Cookie", sessionCookie(token));
    headers.append("Set-Cookie", clearOauth);
    return new Response(null, { status: 302, headers });
  } catch (e) {
    console.error("google callback failed", e instanceof Error ? e.message : e);
    return back(url.origin, returnTo, "google_failed");
  }
}
