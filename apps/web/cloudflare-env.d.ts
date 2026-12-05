declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    OWNER_EMAIL?: string;
    BUCKET?: R2Bucket;
    /** Cloudflare Email Service send binding (wrangler.jsonc "send_email"). */
    EMAIL?: SendEmail;
    /** Secret pepper for sign-in code hashes. Set with `wrangler secret put AUTH_SECRET`. */
    AUTH_SECRET?: string;
    /** Google OAuth client (secrets). */
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    /** Optional From address for sign-in emails. */
    AUTH_EMAIL_FROM?: string;
  }
}
