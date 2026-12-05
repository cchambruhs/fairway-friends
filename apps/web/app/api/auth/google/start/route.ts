import { env } from "cloudflare:workers";
import { pkceChallenge, randomState, safeReturnPath, signInPath } from "../../../../../lib/auth.mjs";

const COOKIE = "__Host-ff_oauth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const returnTo = safeReturnPath(url.searchParams.get("return_to"));
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return Response.redirect(new URL(signInPath(returnTo) + "&error=google_unavailable", url), 302);
  }
  const state = randomState();
  const verifier = randomState() + randomState();
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${url.origin}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  const value = encodeURIComponent(JSON.stringify({ state, verifier, returnTo }));
  return new Response(null, {
    status: 302,
    headers: {
      Location: auth.toString(),
      "Cache-Control": "private, no-store",
      "Set-Cookie": `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
    },
  });
}
