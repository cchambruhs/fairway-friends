import { env } from "cloudflare:workers";
import { checkOrigin, readBody } from "../../../../lib/api";
import { AuthError, CODE_TTL_MS, issueCode } from "../../../../lib/auth.mjs";

const noStore = { "Cache-Control": "private, no-store" };
const FROM = () => env.AUTH_EMAIL_FROM || "Fairway Friends <signin@fairwayleagueplay.com>";

export async function POST(request: Request) {
  const denied = checkOrigin(request);
  if (denied) return denied;
  try {
    if (!env.DB) throw new AuthError("Sign-in is unavailable right now.", 503);
    const body = (await readBody(request, 2000)) as { email?: unknown };
    const { email, code } = await issueCode(env.DB, body.email, env.AUTH_SECRET);
    const minutes = CODE_TTL_MS / 60000;
    const text = `Your Fairway Friends sign-in code is ${code}\n\nIt expires in ${minutes} minutes. If you did not ask for it, ignore this email.`;
    if (env.EMAIL) {
      await env.EMAIL.send({ from: FROM(), to: email, subject: `${code} is your Fairway Friends code`, text });
    } else if (import.meta.env.DEV) {
      console.info(`[dev] sign-in code for ${email}: ${code}`);
    } else {
      throw new AuthError("Email sign-in is not configured yet.", 503);
    }
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    const known = e instanceof AuthError;
    if (!known) console.error("auth/request failed", e instanceof Error ? e.message : e);
    return Response.json(
      { error: known ? e.message : "Could not send a code. Try again." },
      { status: known ? e.status : 500, headers: noStore },
    );
  }
}
