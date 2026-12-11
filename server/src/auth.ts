// Session + password helpers for the standalone multi-tenant AI support
// SaaS — Postgres / Node.js port.
//
// Ported from server/src/actions.ts in the artifact
// (standalone-multi-tenant-ai-support-saas). The crypto changed runtime,
// not construction:
//   - WebCrypto PBKDF2 (artifact) -> node:crypto pbkdf2Sync (here), same
//     parameters: PBKDF2-HMAC-SHA256, 100,000 iterations, 256-bit output.
//     The salt is stored as a hex string and fed to PBKDF2 as its UTF-8
//     bytes, exactly as the artifact's TextEncoder.encode(salt) did, so a
//     hash produced by one runtime verifies under the other.
//   - WebCrypto getRandomValues -> node:crypto randomBytes.
//   - WebCrypto subtle.digest SHA-256 -> node:crypto createHash("sha256").
// Session tokens are 256-bit random values; only their SHA-256 hash is
// stored in the sessions table. The raw token is NEVER returned in a JSON
// response body: server.ts sets it as an httpOnly cookie (see
// buildSessionCookie below) and reads it back from the Cookie header.
// Merchant handlers never accept a session token from a request body or
// query string.
//
// NOTE on the widget conversation token: sendCustomerMessage still
// returns an `access_token` in its JSON body. That is the CUSTOMER
// conversation token (a per-conversation bearer for continuing a chat),
// not a merchant session token, and the artifact returned it the same
// way. The two token kinds must not be confused.

import { createHash, pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "./db.js";
import * as schema from "./schema.js";

export type AccountRow = typeof schema.accounts.$inferSelect;

// ---------------------------------------------------------------------------
// Constants (single source of truth; actions.ts imports these)
// ---------------------------------------------------------------------------

export const SESSION_COOKIE_NAME = "session";
export const SESSION_TTL_MS = 12 * 3600_000;
export const CONVERSATION_TOKEN_TTL_MS = 24 * 3600_000;
export const MAX_LOGIN_FAILURES = 5;
export const LOGIN_LOCKOUT_MS = 15 * 60_000;
export const MAX_VERIFICATION_FAILURES = 3;
export const PBKDF2_ITERATIONS = 100_000;

export const UNAUTHORIZED = "Sign in required.";
export const FORBIDDEN = "That store belongs to a different account.";
export const LOGIN_LOCKED =
  "Too many failed sign-in attempts for this email. Sign-in is locked for 15 minutes — try again after that.";

// Password policy for new merchant accounts: at least 12 characters and
// a mix of letters and numbers (checked server-side at registration).
export const PASSWORD_POLICY_MESSAGE =
  "Password must be at least 12 characters and include both letters and numbers.";

export function passwordPolicyError(password: string): string | null {
  if (password.length < 12) return PASSWORD_POLICY_MESSAGE;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return PASSWORD_POLICY_MESSAGE;
  return null;
}

// ---------------------------------------------------------------------------
// Crypto helpers (node:crypto)
// ---------------------------------------------------------------------------

export function randomToken(prefix: string): string {
  return `${prefix}_${randomBytes(32).toString("hex")}`;
}

export function randomSalt(): string {
  return randomBytes(16).toString("hex");
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function hashPassword(password: string, salt: string): string {
  // Salt is the stored hex string, encoded as UTF-8 — identical input to
  // the artifact's TextEncoder.encode(salt).
  return pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, "sha256").toString("hex");
}

export function constantTimeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export async function mintSession(
  db: Db,
  accountId: number,
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken("sess");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(schema.sessions).values({
    accountId,
    tokenHash: sha256Hex(token),
    expiresAt,
  });
  return { token, expiresAt };
}

/** Resolve a raw session token to its account, or null if unknown / revoked / expired. */
export async function resolveSession(
  db: Db,
  token: string | undefined,
): Promise<{ accountId: number; expiresAt: Date } | null> {
  if (!token) return null;
  const rows = await db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.tokenHash, sha256Hex(token)))
    .limit(1);
  const session = rows[0];
  if (!session || session.revoked || session.expiresAt.getTime() < Date.now()) {
    return null;
  }
  return { accountId: session.accountId, expiresAt: session.expiresAt };
}

export async function revokeSession(db: Db, token: string | undefined): Promise<void> {
  if (!token) return;
  await db
    .update(schema.sessions)
    .set({ revoked: true })
    .where(eq(schema.sessions.tokenHash, sha256Hex(token)));
}

export async function loadAccountById(db: Db, accountId: number): Promise<AccountRow | null> {
  const rows = await db
    .select()
    .from(schema.accounts)
    .where(eq(schema.accounts.id, accountId))
    .limit(1);
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------------
// Handler context
// ---------------------------------------------------------------------------
//
// Handlers receive ONE context object carrying (db, auth) plus the two
// pieces the cookie-based session model needs:
//   - sessionToken: the raw merchant token, taken ONLY from the httpOnly
//     cookie by server.ts. Handlers use it solely to revoke the session
//     on logout; it is never read from a body or query string.
//   - issueSession: mints a session for register/login and parks the raw
//     token on ctx.pendingSession so server.ts can set the cookie. The
//     token never enters a JSON response body.
//
// This is a deliberate, minimal widening of the "(db, auth)" pair in the
// port brief: a bare (db, auth) pair cannot mint a cookie session without
// returning the raw token in JSON, which the hardening rules forbid.

export interface AuthContext {
  accountId?: number;
  expiresAt?: Date | null;
}

export interface HandlerContext {
  db: Db;
  auth: AuthContext;
  sessionToken?: string;
  pendingSession: { token: string; expiresAt: Date } | null;
  issueSession: (accountId: number) => Promise<{ expiresAt: Date }>;
}

export function createHandlerContext(db: Db, sessionToken?: string): HandlerContext {
  const ctx: HandlerContext = {
    db,
    auth: {},
    sessionToken,
    pendingSession: null,
    issueSession: async (accountId: number) => {
      const session = await mintSession(db, accountId);
      ctx.pendingSession = session;
      ctx.auth = { accountId, expiresAt: session.expiresAt };
      return { expiresAt: session.expiresAt };
    },
  };
  return ctx;
}

/** Load the caller's account from ctx.auth, or throw UNAUTHORIZED. */
export async function requireAuth(ctx: HandlerContext): Promise<AccountRow> {
  if (!ctx.auth.accountId) throw new Error(UNAUTHORIZED);
  const account = await loadAccountById(ctx.db, ctx.auth.accountId);
  if (!account) throw new Error(UNAUTHORIZED);
  return account;
}

// ---------------------------------------------------------------------------
// Session cookie
// ---------------------------------------------------------------------------
//
// httpOnly (JS cannot read it), sameSite 'lax', path '/'. `secure` is on
// in production (NODE_ENV=production, i.e. behind HTTPS) and off in
// local development over plain http://localhost, where a Secure cookie
// would never be sent back. Max-Age matches the 12h server-side expiry.

export function buildSessionCookie(token: string, expiresAt: Date): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  return parts.join("; ");
}

export function buildClearSessionCookie(): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  return parts.join("; ");
}

/** Parse the session cookie value out of a Cookie header (no dependency). */
export function parseSessionCookie(cookieHeader: string | undefined): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE_NAME) {
      const value = rest.join("=");
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return undefined;
}
