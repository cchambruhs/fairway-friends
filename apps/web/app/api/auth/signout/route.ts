import { env } from "cloudflare:workers";
import { checkOrigin } from "../../../../lib/api";
import { clearSessionCookie, endSession, readCookie } from "../../../../lib/auth.mjs";

export async function POST(request: Request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    if (env.DB) await endSession(env.DB, readCookie(request.headers.get("cookie")));
  } catch {
    // Clearing the cookie still signs this browser out.
  }
  return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store", "Set-Cookie": clearSessionCookie() } });
}
