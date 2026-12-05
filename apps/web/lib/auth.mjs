// Verified email sign-in for Fairway Friends (replaces ChatGPT Sites identity headers).
// Pure D1 logic so it can be tested with Miniflare. Tables come from drizzle/0008_auth_sessions.sql.

export const CODE_TTL_MS = 10 * 60 * 1000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
export const SEND_WINDOW_MS = 15 * 60 * 1000;
export const MAX_SENDS_PER_WINDOW = 5;
export const MIN_RESEND_MS = 30 * 1000;
export const SESSION_COOKIE = '__Host-ff_session';

export class AuthError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) throw new AuthError('Enter a valid email address.');
  return email;
}

function bytesToHex(bytes) { return [...bytes].map(b => b.toString(16).padStart(2, '0')).join(''); }

function randomToken(bytes = 32) {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  let s = '';
  for (const b of buf) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateCode() {
  // Rejection sampling keeps the 6 digits uniform.
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / 1000000) * 1000000;
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return String(buf[0] % 1000000).padStart(6, '0');
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return bytesToHex(new Uint8Array(digest));
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const codeHash = (email, code, secret) => sha256Hex(`code:${secret}:${email}:${code}`);

/** Creates (or replaces) a one-time code for an email. Returns the plain code for the caller to email. */
export async function issueCode(db, rawEmail, secret, now = Date.now()) {
  if (!secret) throw new AuthError('Sign-in is not configured yet.', 503);
  const email = normalizeEmail(rawEmail);
  const row = await db.prepare('SELECT expires, sent_count, window_start FROM auth_codes WHERE email = ?').bind(email).first();
  let sentCount = 1, windowStart = now;
  if (row && now - row.window_start < SEND_WINDOW_MS) {
    if (row.sent_count >= MAX_SENDS_PER_WINDOW) throw new AuthError('Too many codes requested. Wait 15 minutes and try again.', 429);
    if (now - (row.expires - CODE_TTL_MS) < MIN_RESEND_MS) throw new AuthError('A code was just sent. Wait 30 seconds before asking again.', 429);
    sentCount = row.sent_count + 1; windowStart = row.window_start;
  }
  const code = generateCode();
  await db.prepare(`INSERT INTO auth_codes (email, code_hash, expires, attempts, sent_count, window_start) VALUES (?, ?, ?, 0, ?, ?)
    ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires = excluded.expires, attempts = 0, sent_count = excluded.sent_count, window_start = excluded.window_start`)
    .bind(email, await codeHash(email, code, secret), now + CODE_TTL_MS, sentCount, windowStart).run();
  return { email, code };
}

/** Checks a code. On success creates the user if needed and a session; returns { token, user }. */
export async function verifyCode(db, rawEmail, rawCode, secret, now = Date.now()) {
  if (!secret) throw new AuthError('Sign-in is not configured yet.', 503);
  const email = normalizeEmail(rawEmail);
  const code = String(rawCode ?? '').replace(/\s/g, '');
  const invalid = new AuthError('That code is wrong or expired. Request a new one.', 401);
  if (!/^\d{6}$/.test(code)) throw invalid;
  // Count the attempt before comparing, atomically, so parallel guesses cannot exceed the limit.
  const row = await db.prepare('UPDATE auth_codes SET attempts = attempts + 1 WHERE email = ? AND expires > ? AND attempts < ? RETURNING code_hash')
    .bind(email, now, MAX_ATTEMPTS).first();
  if (!row || !safeEqual(row.code_hash, await codeHash(email, code, secret))) throw invalid;
  const used = await db.prepare('DELETE FROM auth_codes WHERE email = ? AND code_hash = ? RETURNING email').bind(email, row.code_hash).first();
  if (!used) throw invalid; // a parallel request already used it
  return createSession(db, email, null, now);
}

/** Finds or creates the user for a verified email and starts a session. */
export async function createSession(db, rawEmail, name = null, now = Date.now()) {
  const email = normalizeEmail(rawEmail);
  const cleanName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : null;
  await db.prepare('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET name = COALESCE(users.name, excluded.name)')
    .bind('u_' + randomToken(16), email, cleanName, now).run();
  const user = await db.prepare('SELECT id, email, name FROM users WHERE email = ?').bind(email).first();
  const token = randomToken(32);
  await db.prepare('INSERT INTO sessions (token_hash, user_id, expires, created_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex('session:' + token), user.id, now + SESSION_TTL_MS, now).run();
  return { token, user: toSessionUser(user) };
}

export const randomState = () => randomToken(24);

export async function pkceChallenge(verifier) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  let s = '';
  for (const b of digest) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Checks the claims of a Google ID token received directly from Google's token endpoint over TLS
 * (OIDC Core 3.1.3.7 allows skipping signature checks in that case). Returns { email, name }.
 */
export function readGoogleIdToken(idToken, clientId, now = Date.now()) {
  const fail = () => { throw new AuthError('Google sign-in failed. Try again.', 401); };
  const part = String(idToken ?? '').split('.')[1];
  if (!part) fail();
  let claims;
  try { claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=')), c => c.charCodeAt(0)))); } catch { fail(); }
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss)) fail();
  if (claims.aud !== clientId) fail();
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < now) fail();
  if (claims.email_verified !== true || typeof claims.email !== 'string') throw new AuthError('Your Google account email is not verified.', 401);
  return { email: normalizeEmail(claims.email), name: typeof claims.name === 'string' ? claims.name : null };
}

export async function readSession(db, token, now = Date.now()) {
  if (!token || typeof token !== 'string' || token.length > 100) return null;
  const row = await db.prepare('SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires > ?')
    .bind(await sha256Hex('session:' + token), now).first();
  return row ? toSessionUser(row) : null;
}

export async function endSession(db, token) {
  if (!token || typeof token !== 'string' || token.length > 100) return;
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex('session:' + token)).run();
}

/** Keeps the { userId, email, displayName, fullName } shape the rest of the app already uses. */
export function toSessionUser(row) {
  return { userId: row.id, email: row.email, fullName: row.name ?? null, displayName: row.name || row.email };
}

export function readCookie(cookieHeader, name = SESSION_COOKIE) {
  for (const part of String(cookieHeader ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export function sessionCookie(token, maxAgeMs = SESSION_TTL_MS) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(maxAgeMs / 1000)}`;
}

export const clearSessionCookie = () => `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export function safeReturnPath(value) {
  const v = String(value ?? '');
  if (!v.startsWith('/') || v.startsWith('//') || v.includes('\\')) return '/';
  try {
    const url = new URL(v, 'https://app.local');
    if (url.origin !== 'https://app.local' || url.pathname.startsWith('/api/')) return '/';
    return url.pathname + url.search + url.hash;
  } catch { return '/'; }
}

export function signInPath(returnTo = '/') {
  return '/signin?return_to=' + encodeURIComponent(safeReturnPath(returnTo));
}
