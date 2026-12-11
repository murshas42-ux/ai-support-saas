// Express entry point for the standalone multi-tenant AI support SaaS
// (Postgres port).
//
//   npm run build   -> tsc -b server/tsconfig.json && client build
//   node dist/server.js
//
// Routes:
//   POST /api/:action   dispatch to the named action in server/src/actions.ts
//                       Request body: { args: {...} } (the shipped client
//                       envelope) or the fields top-level — the dispatcher
//                       unwraps `args` before zod validation.
//   GET  /healthz       { ok: true } (no auth, no DB touch)
//   GET  /*             the client build from ../client/dist (SPA fallback)
//
// Auth: the merchant session token lives ONLY in the httpOnly `session`
// cookie (see server/src/auth.ts). server.ts resolves it to
// ctx.auth.accountId before dispatch; handlers never see a token in a
// body or query string, and register/login never return one in JSON —
// the cookie is set from ctx.pendingSession after a successful
// login/register call (and only for those two actions: the journey test
// suite registers a scratch tenant internally, and that session must
// never become the caller's cookie).
//
// Test routes: the actions flagged testRoute in actions.ts
// (listTestRuns, runVerificationTests, runTenantAuthTests,
// runJourneyTests) return 404 as if they did not exist unless the
// process runs with ENABLE_TEST_ROUTES=1. Never set that flag in
// production.
//
// Errors: unknown action -> 404 JSON; zod request failure -> 400 JSON
// with the issues; handler errors -> 401 (UNAUTHORIZED), 403
// (FORBIDDEN), 429 (LOGIN_LOCKED), otherwise 400 with the message.
// A response that fails its own zod schema -> 500 (never send a shape
// the contract does not allow).
//
// Rate limiting: a small custom in-memory limiter (no extra dependency,
// no paid service). Buckets (per IP unless noted):
//   - /api/* : max 100 requests / 15 minutes.
//   - login : max 5 attempts / 15 minutes per (email + IP), in addition
//     to the DB-backed 5-failure / 15-minute account lockout in
//     actions.ts. The limiter counts attempts, not outcomes.
//   - register : max 10 / hour (account-creation spam brake).
//   - sendCustomerMessage : max 60 / 15 minutes (widget abuse brake;
//     a real shopper conversation is far below this).
// Limiters are bypassed when test routes are enabled (non-production
// only — buildApp refuses that flag in production) so local suite runs
// are never throttled.
// In-memory state resets on restart and does not share across
// processes/instances — that is a known limitation, not a guarantee;
// the DB lockout is the durable backstop for login abuse.

import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { actions, actionNames } from "./actions.js";
import {
  FORBIDDEN,
  LOGIN_LOCKED,
  UNAUTHORIZED,
  buildClearSessionCookie,
  buildSessionCookie,
  createHandlerContext,
  parseSessionCookie,
  resolveSession,
} from "./auth.js";
import { db, type Db } from "./db.js";

const PORT = Number(process.env.PORT ?? 3000);

// Test routes (listTestRuns, run*Tests) exist only when this flag is
// exactly "1" AND the process is not running in production. The
// combination ENABLE_TEST_ROUTES=1 + NODE_ENV=production is refused
// outright (see buildApp): the server cannot boot that way even if an
// operator sets both flags by mistake on the production host.
const TEST_ROUTES_ENABLED =
  process.env.ENABLE_TEST_ROUTES === "1" &&
  process.env.NODE_ENV !== "production";

// ---------------------------------------------------------------------------
// Rate limiting (in-memory, per process)
// ---------------------------------------------------------------------------

interface Bucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(windowMs: number, max: number) {
  const buckets = new Map<string, Bucket>();
  return {
    /** Returns true when the call is allowed (and counts it). */
    allow(key: string): boolean {
      const now = Date.now();
      const bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return true;
      }
      if (bucket.count >= max) return false;
      bucket.count += 1;
      return true;
    },
    /** Drop expired buckets so the map cannot grow without bound. */
    prune(): void {
      const now = Date.now();
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key);
      }
    },
  };
}

const API_WINDOW_MS = 15 * 60_000;
const API_MAX_PER_WINDOW = 100;
const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_MAX_PER_WINDOW = 5;

const REGISTER_WINDOW_MS = 60 * 60_000;
const REGISTER_MAX_PER_WINDOW = 10;
const CUSTOMER_MSG_WINDOW_MS = 15 * 60_000;
const CUSTOMER_MSG_MAX_PER_WINDOW = 60;

const apiLimiter = createRateLimiter(API_WINDOW_MS, API_MAX_PER_WINDOW);
const loginLimiter = createRateLimiter(LOGIN_WINDOW_MS, LOGIN_MAX_PER_WINDOW);
const registerLimiter = createRateLimiter(REGISTER_WINDOW_MS, REGISTER_MAX_PER_WINDOW);
const customerMsgLimiter = createRateLimiter(CUSTOMER_MSG_WINDOW_MS, CUSTOMER_MSG_MAX_PER_WINDOW);

// Prune expired buckets every 5 minutes (unref'd so it never keeps the
// process alive on its own).
setInterval(() => {
  apiLimiter.prune();
  loginLimiter.prune();
  registerLimiter.prune();
  customerMsgLimiter.prune();
}, 5 * 60_000).unref();

function clientIp(req: Request): string {
  // req.ip honours X-Forwarded-For only when trust proxy is set (see
  // buildApp: one proxy hop in production, e.g. Render's edge, so rate
  // limits key on the real client instead of the shared proxy address).
  return req.ip ?? req.socket.remoteAddress ?? "unknown";
}

// ---------------------------------------------------------------------------
// Error sanitising
// ---------------------------------------------------------------------------

// Drizzle / Postgres errors carry the SQL text (and sometimes table or
// constraint names) in their message, and pg errors carry a SQLSTATE
// code. Those details must never reach a client in a 400 body —
// handlers throw curated business messages for everything the client
// is meant to see, so anything that smells like a database/driver
// failure gets one generic reply instead, with the full error logged
// server-side. Walks the `cause` chain because drizzle wraps the
// underlying pg error.
function isDatabaseError(err: unknown, depth = 0): boolean {
  if (!err || typeof err !== "object" || depth > 3) return false;
  const e = err as {
    name?: unknown;
    code?: unknown;
    message?: unknown;
    cause?: unknown;
  };
  if (
    typeof e.code === "string" &&
    /^[0-9A-Z]{5}$/.test(e.code) &&
    e.code !== "00000"
  ) {
    return true;
  }
  if (typeof e.name === "string" && /drizzle|postgres/i.test(e.name)) {
    return true;
  }
  if (typeof e.message === "string") {
    if (
      /drizzle/i.test(e.message) ||
      /duplicate key value violates/i.test(e.message) ||
      /violates (foreign key|unique|check|not-null)/i.test(e.message) ||
      /relation "[^"]+" does not exist/i.test(e.message) ||
      /column "[^"]+" does not exist/i.test(e.message) ||
      /syntax error at or near/i.test(e.message) ||
      /current transaction is aborted/i.test(e.message) ||
      /password authentication failed/i.test(e.message) ||
      /connect ECONNREFUSED|getaddrinfo|Connection terminated|timeout expired/i.test(
        e.message,
      )
    ) {
      return true;
    }
  }
  return isDatabaseError(e.cause, depth + 1);
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------

export function buildApp(database: Db): express.Express {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ENABLE_TEST_ROUTES === "1"
  ) {
    throw new Error(
      "Refusing to start: ENABLE_TEST_ROUTES=1 is not allowed with NODE_ENV=production.",
    );
  }

  const app = express();
  app.disable("x-powered-by");
  if (process.env.NODE_ENV === "production") {
    // Behind exactly one proxy hop in production (Render). Without
    // this every visitor would share the proxy's IP rate-limit bucket.
    app.set("trust proxy", 1);
  }
  // Security headers on every response. The widget is same-origin for
  // now, so framing is restricted to self; revisit frame-ancestors
  // before offering cross-origin widget embedding.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'self'");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  });
  app.use(express.json({ limit: "1mb" }));

  app.get("/healthz", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post("/api/:action", async (req: Request, res: Response) => {
    const name = req.params.action;
    const def = actions[name];

    // Unknown action — or a test-only action while the flag is off —
    // 404s identically, as if the route did not exist.
    if (!def || (def.testRoute && !TEST_ROUTES_ENABLED)) {
      res.status(404).json({ error: `Unknown action: ${name}` });
      return;
    }

    // Global API rate limit: 100 requests / 15 min per IP.
    if (!TEST_ROUTES_ENABLED && !apiLimiter.allow(clientIp(req))) {
      res.status(429).json({
        error: "Too many requests. Please wait a few minutes and try again.",
      });
      return;
    }

    // The shipped client posts every action as { args: {...} } (see
    // client/src/api.ts); top-level bodies are also accepted, so unwrap
    // the envelope here, before validation and before the login limiter
    // reads the email, and use the args object when the body has one,
    // otherwise the body itself. This is the one place the envelope is
    // handled — no handler, schema, or auth logic changes.
    const rawBody =
      req.body !== null && typeof req.body === "object" && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};
    const body =
      rawBody.args !== null &&
      typeof rawBody.args === "object" &&
      !Array.isArray(rawBody.args)
        ? (rawBody.args as Record<string, unknown>)
        : rawBody;

    // Login-specific limit: 5 attempts / 15 min per (email + IP).
    // Counts every attempt, success or failure; the DB lockout in
    // actions.ts is the durable backstop.
    if (name === "register" && !TEST_ROUTES_ENABLED && !registerLimiter.allow(clientIp(req))) {
      res.status(429).json({
        error: "Too many sign-ups from this address. Please wait and try again later.",
      });
      return;
    }
    if (
      name === "sendCustomerMessage" &&
      !TEST_ROUTES_ENABLED &&
      !customerMsgLimiter.allow(clientIp(req))
    ) {
      res.status(429).json({
        error: "Too many messages. Please wait a few minutes and try again.",
      });
      return;
    }
    if (name === "login") {
      const email =
        typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!TEST_ROUTES_ENABLED && !loginLimiter.allow(`${email}:${clientIp(req)}`)) {
        res.status(429).json({
          error:
            "Too many sign-in attempts from this address. Please wait 15 minutes and try again.",
        });
        return;
      }
    }

    // Resolve the merchant session from the httpOnly cookie only.
    const rawToken = parseSessionCookie(req.headers.cookie);
    const ctx = createHandlerContext(database, rawToken);
    if (rawToken) {
      const session = await resolveSession(database, rawToken);
      if (session) {
        ctx.auth = { accountId: session.accountId, expiresAt: session.expiresAt };
      }
    }

    const parsed = def.request.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid request", issues: parsed.error.issues });
      return;
    }

    try {
      const result = await def.handler(ctx, parsed.data);
      const checked = def.response.safeParse(result);
      if (!checked.success) {
        console.error(`Action ${name} returned an invalid response:`, checked.error.issues);
        res.status(500).json({ error: "Internal error." });
        return;
      }
      // Set the session cookie after login/register only. (The journey
      // test suite registers a scratch tenant internally, which parks a
      // session on the same ctx — that session must never become the
      // caller's cookie.) Clear it on logout.
      if (ctx.pendingSession && (name === "login" || name === "register")) {
        res.setHeader(
          "Set-Cookie",
          buildSessionCookie(ctx.pendingSession.token, ctx.pendingSession.expiresAt),
        );
      } else if (name === "logout") {
        res.setHeader("Set-Cookie", buildClearSessionCookie());
      }
      res.json(checked.data);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === UNAUTHORIZED) {
        res.status(401).json({ error: message });
      } else if (message === FORBIDDEN) {
        res.status(403).json({ error: message });
      } else if (message === LOGIN_LOCKED) {
        res.status(429).json({ error: message });
      } else if (isDatabaseError(err)) {
        // Database/driver failure: never leak SQL, table/constraint
        // names or connection details to the client. Log it here and
        // return one generic reply; the status stays 400 so the
        // client-side error contract is unchanged.
        console.error(`Action ${name} failed with a database error:`, err);
        res.status(400).json({ error: "Something went wrong. Please try again." });
      } else {
        res.status(400).json({ error: message });
      }
    }
  });

  // Static client build (written by the client sibling into
  // ../client/dist). If it is absent (server-only run), the API and
  // /healthz still work; the missing build is logged once at startup.
  const here = dirname(fileURLToPath(import.meta.url));
  const clientDist = join(here, "..", "client", "dist");
  if (existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(join(clientDist, "index.html"));
    });
  } else {
    console.warn(
      `Client build not found at ${clientDist} — serving API only. ` +
        "Run the client build to serve the merchant console.",
    );
  }

  return app;
}

// 404 for anything else that fell through (e.g. unknown /api path with a
// non-POST method) — JSON, not Express's HTML error page.
export function attachFallback(app: express.Express): void {
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "Not found." });
  });
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("Unhandled error:", err);
    res.status(500).json({ error: "Internal error." });
  });
}

const isMain =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  const app = buildApp(db);
  attachFallback(app);
  app.listen(PORT, () => {
    console.log(`AI support SaaS listening on port ${PORT}`);
    console.log(`Actions available (${actionNames.length}): ${actionNames.join(", ")}`);
  });
}
