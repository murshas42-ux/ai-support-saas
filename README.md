# Standalone Multi-Tenant AI Support SaaS

A standalone multi-tenant AI customer-support SaaS for small Shopify (and
non-Shopify) stores: email-gated order-status lookup, returns/refund approval
queue, merchant dashboard, AI support widget, test-mode billing. Ported from
the Muse artifact `standalone-multi-tenant-ai-support-saas` to a deployable
Node.js + Postgres service. $0 stack: Render free web service + Neon Free
Postgres.

## Stack

- Server: Node.js + Express + Drizzle ORM (`pg`), TypeScript, npm
- Client: React 19 + Vite + TanStack Query
- Database: Postgres (Neon Free in production)
- Auth: PBKDF2-HMAC-SHA256 passwords, 256-bit session tokens stored as
  SHA-256 hashes, httpOnly cookies, 12h sessions, 5-failure / 15-min login
  lockout, 24h sliding widget conversation tokens

## Scripts

| Command | What it does |
|---|---|
| `npm ci` | Install dependencies |
| `npm run build` | Typecheck + build server (`dist/`) + client (`client/dist/`) |
| `npm start` | Run the built server (`node dist/server.js`) |
| `npm run dev` | Run the server from source (tsx) |
| `npm run migrate` | Apply `drizzle/0001_postgres_init.sql` to `DATABASE_URL` |
| `npm run seed` | Clean re-seed: demo tenant + 20 prospects + 6 campaign drafts + 12 tasks |
| `npm run typecheck` | Strict typecheck, server + client |

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | Neon **pooled** connection string. The server refuses to boot without it. |
| `PORT` | No | Render provides it; defaults to 3000 locally. |
| `NODE_ENV` | No | Set `production` on Render (enables the `Secure` cookie flag). |
| `DEMO_MERCHANT_PASSWORD` | No | Password for the seeded demo merchant (`demo@northwind.example`). If unset, the seed generates a random one and prints it once. |
| `ENABLE_TEST_ROUTES` | No | `=1` enables the test-suite routes (`runVerificationTests`, `runTenantAuthTests`, `runJourneyTests`, `listTestRuns`). **Never set this in production** — default is off (routes 404). |

## Deploy (Render free + Neon Free, $0, no card)

1. **Neon:** create a Free project at neon.tech, copy the **pooled**
   connection string.
2. **Database:** from a checkout of this repo, run
   `DATABASE_URL=<pooled string> npm run migrate` then
   `DATABASE_URL=<pooled string> DEMO_MERCHANT_PASSWORD=<choose one> npm run seed`.
   Both are idempotent.
3. **Render:** create a free web service from this repo (Node 20+).
   Build command: `npm ci && npm run build`. Start command:
   `node dist/server.js`. Environment: `DATABASE_URL` (the same pooled
   string), `NODE_ENV=production`. Do **not** set `ENABLE_TEST_ROUTES`.
4. **Verify:** `GET /healthz` returns `{"ok":true}`; open the service URL,
   sign in with the demo merchant account, and confirm the dashboard loads.
   Cold start after idle is ~60s on the free tier (Render sleep + Neon
   scale-to-zero).

## API

`POST /api/<action>` with JSON body `{ "args": { ... } }` (top-level fields
also accepted). Session is carried by an httpOnly cookie; do not send tokens
in request bodies. `GET /healthz` returns `{"ok":true}`. Unknown actions
return 404 `{"error": "Unknown action: ..."}`.

## Pricing (test mode only)

Starter $49/mo (~300 resolved conversations), Growth $69/mo billed annually
($828/year) or $79/mo billed monthly ($948/year), 14-day trial. Billing in
this code is test-mode only — no real charge can be created until real
Stripe/Paddle billing is separately approved and wired.

## Pre-production items (open, before real merchants)

- Operator actions (`listProspects`, `addProspect`, `listCampaignDrafts`,
  `listTasks`, …) — DONE 2026-12-11: all six require a valid merchant
  session (401 unauthenticated, verified over HTTP). Residual: any
  registered merchant can reach them; a dedicated operator role is
  still open before onboarding untrusted merchants at scale.
- Refuse to boot with `ENABLE_TEST_ROUTES=1` + `NODE_ENV=production`
  — DONE 2026-12-09: `server.ts` throws at startup on that combination
  and the flag is ignored in production (verified over HTTP).
- DB-failure errors currently include drizzle SQL text in the 400 body —
  DONE 2026-12-09: `server.ts` now returns one generic 400 reply for
  database/driver errors and logs the full error server-side (verified
  over HTTP against an unreachable database).
- No backups exist on either free tier; arrange an external backup routine
  before real merchant data lands.
- Legal review of privacy / data-processing terms is still pending.

## Verification (2026-11-29, this repo)

- Clean-copy `npm ci && npm run build` passes; server + client typecheck 0 errors.
- Suites run over HTTP against a real Postgres engine (PGlite):
  `runVerificationTests` 22/22, `runTenantAuthTests` 18/18,
  `runJourneyTests` 10/10 — 50/50. Per-case evidence:
  `VERIFY_NOTES.md`.
- Not verified: live Neon TCP path, deployed Render service, real-browser
  end-to-end, production `Secure` cookie, concurrent rate limiting.
