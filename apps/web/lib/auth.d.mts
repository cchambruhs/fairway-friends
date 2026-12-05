export const SESSION_COOKIE: string;
export const CODE_TTL_MS: number;
export class AuthError extends Error { status: number; constructor(message: string, status?: number); }
export type SessionUser = { userId: string; email: string; fullName: string | null; displayName: string };
export function normalizeEmail(value: unknown): string;
export function issueCode(db: D1Database, email: unknown, secret: string | undefined, now?: number): Promise<{ email: string; code: string }>;
export function verifyCode(db: D1Database, email: unknown, code: unknown, secret: string | undefined, now?: number): Promise<{ token: string; user: SessionUser }>;
export function readSession(db: D1Database, token: string | null, now?: number): Promise<SessionUser | null>;
export function endSession(db: D1Database, token: string | null): Promise<void>;
export function readCookie(cookieHeader: string | null | undefined, name?: string): string | null;
export function sessionCookie(token: string, maxAgeMs?: number): string;
export function clearSessionCookie(): string;
export function safeReturnPath(value: unknown): string;
export function signInPath(returnTo?: string): string;
export function createSession(db: D1Database, email: unknown, name?: string | null, now?: number): Promise<{ token: string; user: SessionUser }>;
export function randomState(): string;
export function pkceChallenge(verifier: string): Promise<string>;
export function readGoogleIdToken(idToken: unknown, clientId: string, now?: number): { email: string; name: string | null };
