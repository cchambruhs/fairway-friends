import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { readCookie, readSession } from "../lib/auth.mjs";

export type SessionUser = {
  userId: string;
  displayName: string;
  email: string;
  fullName: string | null;
};

/** The signed-in user from a verified D1 session cookie, or null. Never trusts identity headers. */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (!env.DB) return null;
  const token = readCookie((await headers()).get("cookie"));
  if (!token) return null;
  try {
    return await readSession(env.DB, token);
  } catch {
    return null;
  }
}
