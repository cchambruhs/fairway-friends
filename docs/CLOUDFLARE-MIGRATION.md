# Moving apps/web off Polsia / ChatGPT Sites to our own Cloudflare

Target: the `apps/web` Worker on Caleb's Cloudflare account, served at fairwayleagueplay.com.

## What changed in code
- Identity: ChatGPT Sites `oai-authenticated-user-*` headers are no longer read anywhere. Sign-in is a 6-digit email code
  (`lib/auth.mjs`, `app/api/auth/{request,verify,signout}`, `/signin`). Codes and session tokens are stored only as SHA-256 hashes
  in D1 (`drizzle/0008_auth_sessions.sql`). Sessions: `__Host-ff_session` cookie, HttpOnly, Secure, SameSite=Lax, 30 days.
- Limits: code expires in 10 min, 5 guesses per code, 5 codes per email per 15 min, 30 s between resends.
- `app/auth.ts#getSessionUser()` returns the same `{userId,email,displayName,fullName}` shape the old helper did, so leagues,
  Clubhouses, gear and photos are unchanged. Owner rights still come from `OWNER_EMAIL` (now a secret).
- Email: Cloudflare Email Service `send_email` binding `EMAIL`. No paid provider.
- Deploy config: `apps/web/wrangler.jsonc` (D1 `fairway-friends`, R2 `fairway-friends-photos`, custom domains).

## Keeping existing memberships
Old leagues/Clubhouses store ChatGPT user ids. Before people sign in, insert a `users` row per known person with their old id:
`INSERT INTO users (id,email,name,created_at) VALUES ('<old chatgpt user id>','<their email>','<name>',unixepoch()*1000);`
Signing in with that email then reuses the old id. Polsia itself holds 1 account and 0 rounds (checked 2026-12-05).

## Verified locally (2026-12-05)
Built with `npm run build`, ran `wrangler dev --local` on the build, applied migrations 0000-0008: request code -> email binding
called -> wrong code 401 -> cross-site 403 -> right code sets cookie -> `/api/data` shows signed in -> sign-out ends session.
Forged `oai-authenticated-user-*` headers are ignored. Not yet deployed to Cloudflare.

## Google sign-in (free)
`/api/auth/google/start` → Google → `/api/auth/google/callback` (state + PKCE, ID token claims checked: iss, aud, exp,
email_verified). Same `users` row as email-code sign-in for the same email. Needs secrets `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET`; authorized redirect URI `https://fairwayleagueplay.com/api/auth/google/callback`.
Without them the button falls back to an error message and email codes still work.
Note: Cloudflare Email Service on the free Workers plan only delivers to verified destination addresses.
