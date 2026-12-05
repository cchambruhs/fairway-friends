import { env } from "cloudflare:workers";
import { checkOrigin, readBody } from "../../../../lib/api";
import { AuthError, sessionCookie, verifyCode } from "../../../../lib/auth.mjs";

const noStore = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    if (!env.DB) throw new AuthError("Sign-in is unavailable right now.", 503);
    const body = (await readBody(request, 2000)) as { email?: unknown; code?: unknown };
    const { token, user } = await verifyCode(env.DB, body.email, body.code, env.AUTH_SECRET);
    return Response.json(
      { ok: true, user: { email: user.email, displayName: user.displayName } },
      { headers: { ...noStore, "Set-Cookie": sessionCookie(token) } },
    );
  } catch (e) {
    const known = e instanceof AuthError;
    if (!known) console.error("auth/verify failed", e instanceof Error ? e.message : e);
    return Response.json(
      { error: known ? e.message : "Could not sign you in. Try again." },
      { status: known ? e.status : 500, headers: noStore },
    );
  }
}
