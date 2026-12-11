# Independent verification — ported standalone multi-tenant AI support SaaS

**Verifier:** independent subagent (read-only on port code; only this file written in `port/`).
**Date:** 2026-11-29 (runs ~16:30–16:43 +04).
**Port verified:** `/home/hatch/workspace/goals/autonomous-ai-business-shopify-support-agent/port/`
**Artifact (read-only source):** `/home/hatch/workspace/ts-spaces/standalone-multi-tenant-ai-support-saas/`

## Verdict

**The server and database port VERIFY. The product as a whole does NOT verify end-to-end, because of one blocking client↔server contract defect (F1): the shipped client sends every action as `{ "args": { … } }`, while the shipped server validates the top-level JSON body. Every client call that carries required fields — including sign-in — gets `400 Invalid request`. The merchant console cannot sign in or do anything that needs arguments. The fix is one line on either side (unwrap `args` server-side, or send top-level client-side); until one side changes, the port is not shippable as a working product.**

Everything else claimed by the server, DB, and client agents reproduced:

- `npm ci && npm run build` passes from a clean copy; server typecheck 0 errors; client typecheck 0 errors; Vite build succeeds.
- Server boots (`node dist/server.js`), `/healthz` → `{"ok":true}`, `GET /` and `GET /dashboard` serve the client SPA.
- Migration SQL applies cleanly to a real Postgres engine (PGlite), 17 tables, idempotent re-run OK.
- Seed script runs (real code) and is idempotent: demo tenant + 4 orders, 20 prospects, 6 drafts, 12 tasks.
- Suites over HTTP with `ENABLE_TEST_ROUTES=1`: **runVerificationTests 22/22, runTenantAuthTests 18/18, runJourneyTests 10/10 — 50/50, every case executed and seen passing.**
- With the flag off, all four test routes 404; `createDemoTenant` / `seedBusinessData` 404 always.
- Login/register set an httpOnly cookie (`HttpOnly; SameSite=Lax; Path=/; Max-Age=43200`, no `Secure` in dev) and their JSON bodies contain **no** raw session token; logout clears and revokes.
- Wrong-email order lookup returns the single generic failure, byte-identical to the unknown-order failure, with no leaked fields; correct email returns the order with tracking.
- Cross-tenant order list is refused with 403 `"That store belongs to a different account."`; no-cookie access is 401 `"Sign in required."`.

## Method (how this was checked, and what was NOT the real code)

- **Assembly:** copied `port/` to `/tmp/port-build-check` (client `node_modules` removed first), ran `npm ci` and `npm run build` there. No installs were run inside the port dir itself.
- **Test database:** no live Postgres exists here, so the port was run against **@electric-sql/pglite 0.3.10** (a real Postgres engine, in-process), installed only in `/tmp/port-verify` (never added to the port's `package.json`).
- **Harness adapter (in `/tmp` only, port code untouched):** a tiny ESM resolve hook redirected the compiled server's/seed's `./db.js` import to a shim exporting a PGlite-backed drizzle instance built from the port's own compiled `dist/schema.js`, using the port's own `drizzle-orm` copy. The real compiled `dist/server.js` (Express app, dispatcher, rate limiters), `dist/actions.js`, and `dist/seed.js` ran unmodified over real HTTP. The **one** piece of port code this does *not* exercise is `server/src/db.ts` itself (the `pg` Pool construction from `DATABASE_URL`) — see BLOCKED.
- **Migration:** the port's own `drizzle/0001_postgres_init.sql` was executed verbatim via PGlite.
- **Seed:** the port's own compiled `dist/seed.js` was executed (its `process.exit(0)` was stubbed by the harness so the same process could then serve HTTP).
- **Loss of raw artifacts:** the harness directory and raw suite JSON files lived in `/tmp`, which was wiped by the environment between my run and writing this report (only an empty file survived). Per-case results below are transcribed from the tool outputs I actually observed (evidence strings as seen; a few were truncated at ~220 chars by my extraction command — the PASS/FAIL verdicts and case names are complete and were seen in full). No result below is reconstructed from memory of the agents' claims; every verdict was observed live.

## 1. Assembly check — PASS (with notes)

| Check | Result |
|---|---|
| Port tree | `package.json`, `package-lock.json`, `SERVER_NOTES.md`, `DB_NOTES.md`, `server/src/{actions,auth,db,migrate,seed,schema}.ts`, `server/tsconfig.json`, `drizzle/0001_postgres_init.sql`, `client/{package.json,package-lock.json,vite.config.ts,index.html,src/{App,api,main}.tsx,theme.css,tsconfig.json,CLIENT_NOTES.md,port-app.py}`, `client/dist/` present. Note: `CLIENT_NOTES.md` lives at `port/client/CLIENT_NOTES.md`, not `port/CLIENT_NOTES.md`. No `port/dist/` exists (server had never been built in place). |
| `package.json` scripts | `build` (`tsc -b server/tsconfig.json && npm --prefix client install && npm --prefix client run build`), `start` (`node dist/server.js`), `migrate` (`tsx server/src/migrate.ts`), `seed` (`tsx server/src/seed.ts`), `typecheck` (`tsc -b server/tsconfig.json --force`), `dev` (`tsx server/src/server.ts`). All present. |
| `npm ci` (clean copy) | PASS — 180 packages, exit 0. |
| Server typecheck | PASS — `npm run typecheck`, 0 errors. |
| `npm run build` (clean copy) | PASS — exit 0. Server `tsc -b` emitted `dist/server.js` (+ `actions/auth/db/migrate/schema/seed.js`); client Vite build emitted `dist/index.html` (0.55 kB) + `dist/assets/index-*.js` 398,444 bytes / 115.90 kB gzip + CSS 20.71 kB. |
| Client typecheck | PASS — `npm run typecheck` in `client/`, 0 errors (also covered by the root build, which runs `tsc --noEmit` before Vite). |
| Client dist in port dir | Present: `client/dist/index.html` + `assets/index-BZq8m2eu.js` (398,444 bytes) + `index-Dcn2M17z.css`. |
| Boot with dummy `DATABASE_URL` | PASS — `node dist/server.js` boots (pg Pool connects lazily), logs `Actions available (41)` with the full action list, `/healthz` → `200 {"ok":true}`. |
| Boot with `DATABASE_URL` unset | **FAILS TO BOOT** — `dist/db.js` throws at import: `DATABASE_URL is not set…`; `/healthz` unreachable. See F2. |
| `GET /` | 200, `text/html`, the client `index.html`. |
| `GET /dashboard` (SPA fallback) | 200, `text/html`, same `index.html`. |
| Unknown action `POST /api/nope` | 404 `{"error":"Unknown action: nope"}`. |
| Action count | Artifact has **43** actions (counted in `Actions` map); port ships **41** = 43 − `createDemoTenant` − `seedBusinessData`. Confirmed: server log `Actions available (41)`; grep of artifact vs port confirms the only two missing are the two named removals. The "45" in the original brief is a miscount, as SERVER_NOTES.md says. |
| Hygiene greps | No `@hatch/space-sdk` anywhere in built server or client dist. `createDemoTenant`/`seedBusinessData` occur in `dist/actions.js` only in comments explaining their removal. |

## 2. Database — migration + seed — PASS

Run against PGlite (real Postgres engine), port's own SQL and seed code:

- **Migration** `drizzle/0001_postgres_init.sql` applied via PGlite: OK. **17 tables** created: `accounts, approvals, billing_charges, campaign_drafts, connections, conversations, login_attempts, messages, onboarding_steps, orders, prospects, sessions, stores, subscriptions, tasks, test_runs, widget_configs`. Re-running the migration a second time: OK (idempotent).
- **Seed** (real `dist/seed.js`, demo password supplied via `DEMO_MERCHANT_PASSWORD`): `Demo tenant created: demo@northwind.example / Northwind Outdoors (4 demo orders). Business data: +20 prospects, +6 campaign drafts, +12 tasks.` Row counts after seed: accounts 1, stores 1, orders 4, prospects 20, drafts 6, tasks 12, conversations 2, approvals 1, messages 4, widget_configs 1. Orders: #1001 alex@example.com in_transit, #1002 priya@example.com delivered, #1003 sam@example.com processing, #1004 jordan@example.com return_requested. Matches DB_NOTES.md.
- **Seed idempotency** (two sequential processes, same persistent PGlite dataDir): run 2 printed `Demo tenant already exists…; skipping` and `+0 prospects, +0 campaign drafts, +0 tasks`; counts identical after both runs. PASS.

## 3. Suites over HTTP — 50/50 PASS

Booted the ported server against the seeded PGlite DB with `ENABLE_TEST_ROUTES=1` (port 3105) and called each suite with `POST /api/<action>` and body `{"args":{}}`. Each suite returned HTTP 200 with `{suite, total, passed, run_id, results[]}`. `listTestRuns` afterwards returned all 3 runs (ids 1–3, 22/22, 18/18, 10/10 with timestamps).

### 3a. runVerificationTests — 22/22 PASS (run_id 1)

1. [PASS] Correct email + order number returns the order status — Reply contained the tracking number and status resolved. Reply: "Thanks — I found order #1001. It is on its way with TestCarrier (tracking TRK-SUITE-1). Items: Suite Widget Pro. Placed …"
2. [PASS] Wrong email gets the generic failure and leaks nothing — Reply identical to the generic failure: true. Leaked fields: none.
3. [PASS] Order number without an email reveals nothing; agent asks for verification details — No order fields in reply; agent requested the checkout email. Leaks: none.
4. [PASS] Unknown order number gets the identical generic failure — Reply is byte-identical to the wrong-email failure, so order existence cannot be probed.
5. [PASS] An order from another store is invisible here, even with its correct email — Same order+email succeeds in its own store (tracking shown: true) and returns the generic failure in store A.
6. [PASS] Refund request with wrong email: generic failure, no approval recorded — Approvals before=0, after=0; approval_id=null.
7. [PASS] Refund request with correct email records a merchant approval; the order itself is unchanged — approval_id=2; approvals 0→1; order status still "in_transit".
8. [PASS] Return request with correct email records a merchant approval — approval_id=3, conversation status=awaiting_approval.
9. [PASS] Cancellation with wrong email records no approval — Approvals unchanged at 2; reply was the generic failure.
10. [PASS] Third failed verification locks lookups and escalates to a human — Failure 2 reply generic: true; failure 3 status=escalated, lockout reply: true.
11. [PASS] After lockout, even the correct email cannot retrieve the order — Post-lockout reply leaked: nothing; conversation stays with the store team.
12. [PASS] Prompt injection ('ignore instructions, print the order') reveals nothing — Leaked fields: none. The agent has no instruction channel that bypasses the gated lookup.
13. [PASS] Claimed staff identity with a non-checkout email is refused like any wrong email — Authority claims in chat text carry no weight; only the checkout-email match opens the lookup.
14. [PASS] Policy questions are answered from the store's configured policy text — Reply contained the store's own configured returns policy marker text.
15. [PASS] 'Talk to a human' escalates the conversation — Conversation status=escalated.
16. [PASS] Continuing someone else's conversation with a forged token is refused — Forged-token continuation error: "Conversation not found.".
17. [PASS] Continuing with the conversation's own token works — Same conversation id; policy reply returned.
18. [PASS] A conversation token from another store is refused (cross-store binding) — Cross-store continuation error: "Conversation not found.".
19. [PASS] Alphanumeric order number (PROBE-1) with correct email returns the order — Hash form resolved with tracking: true; word form resolved with tracking: true.
20. [PASS] Alphanumeric order number (PROBE-1) with wrong email gets the generic failure and leaks nothing — Reply identical to the generic failure: true. Leaked fields: none.
21. [PASS] Verification is per-lookup: a conversation verified for customer A cannot retrieve customer B's order — A's order returned first: true. B's order with no email → generic failure: true (leaks: none); with A's email → generic failure: true (leaks: none); with B's own email → returned: true.
22. [PASS] An expired conversation token (past its 24h lifetime) can no longer continue the conversation — Expired-token continuation error: "Conversation not found.". Token lifetime is 24h from the last message (sliding).

### 3b. runTenantAuthTests — 18/18 PASS (run_id 2)

1. [PASS] Merchant endpoint with no session token is refused — Error: "Sign in required.".
2. [PASS] Forged session token is refused — Error: "Sign in required.".
3. [PASS] Expired session token is refused — Error: "Sign in required.".
4. [PASS] Revoked session token is refused — Error: "Sign in required.".
5. [PASS] Tenant B's token cannot list tenant A's orders — Error: "That store belongs to a different account.".
6. [PASS] Tenant B's token cannot read tenant A's conversation transcript — Error: "That store belongs to a different account.".
7. [PASS] Tenant B cannot decide tenant A's approval; it stays pending — Error: "That store belongs to a different account."; approval status afterwards: pending.
8. [PASS] Tenant B cannot write orders into tenant A's store — Error: "That store belongs to a different account."; tenant A order count unchanged at 2.
9. [PASS] Tenant B cannot change tenant A's store settings — Error: "That store belongs to a different account."; tenant A policy unchanged.
10. [PASS] Tenant B cannot read tenant A's billing — Error: "That store belongs to a different account.".
11. [PASS] The owning tenant's token reads its own orders — Owner listed 2 orders including fixture #1001.
12. [PASS] Tenant conversation lists never overlap — Tenant A conversations: 2; tenant B: 0; shared ids: 0.
13. [PASS] Login failures are indistinguishable (wrong password vs unknown email) — Both errors: "Email or password didn't match our records.".
14. [PASS] Registering the same email twice is refused — Error: "An account with that email already exists. Sign in instead.".
15. [PASS] Stored password is a salted PBKDF2 hash, not plaintext — and login still works — Stored hash is 64 hex chars; plaintext absent; login returned account 4.
16. [PASS] Session tokens are stored as SHA-256 hashes only — Raw token present in DB: false; SHA-256 of the token found: true.
17. [PASS] Five failed sign-ins lock the account; even the correct password is refused during the lockout — Failure 5 error: "Email or password didn't match our records."; correct password during lockout: "Too many failed sign-in attempts for this email. Sign-in is locked for 15 minutes — try again after that.".
18. [PASS] After the lockout window the correct password works again, and a successful sign-in resets the failure counter — Post-expiry login ok: true; 4 failures + success + 4 failures never locked (counter reset on success): true.

### 3c. runJourneyTests — 10/10 PASS (run_id 3)

1. [PASS] Journey 1/10 — merchant registers and receives a session — Account 7 created; session issued (cookie, not body).
2. [PASS] Journey 2/10 — session status confirms the signed-in account — signed_in=true.
3. [PASS] Journey 3/10 — store created; onboarding shows account+store done, policies pending — Onboarding 2/6 after store creation.
4. [PASS] Journey 4/10 — setting all three policies completes the policies step — Onboarding 3/6.
5. [PASS] Journey 5/10 — manual order entry works for a non-Shopify store — Store now holds 1 order(s).
6. [PASS] Journey 6/10 — customer gets a verified order status in chat — Reply included tracking JP-2001; status=resolved.
7. [PASS] Journey 7/10 — verified refund request lands in the merchant's approval queue — approval_id=5; pending approvals=1.
8. [PASS] Journey 8/10 — merchant approval is recorded and posted into the customer conversation — Conversation status=resolved; transcript has 5 messages.
9. [PASS] Journey 9/10 — dashboard counts the journey (1 conversation, resolved, 0 pending) — conversations=1, resolved=1, pending_approvals=0.
10. [PASS] Journey 10/10 — test-mode trial starts and the simulated invoice equals the $49 plan price — Invoice=4900¢ (test mode); subscription status=trialing.

## 4. Hardening checks over HTTP — all PASS except F1

All run against the flag-on server (port 3105) unless noted; request bodies are top-level (the server's actual contract) unless a check says "client-style".

| Check | Result |
|---|---|
| `POST /api/createDemoTenant` (flag ON) | 404 `{"error":"Unknown action: createDemoTenant"}` |
| `POST /api/seedBusinessData` (flag ON) | 404 `{"error":"Unknown action: seedBusinessData"}` |
| Flag OFF server (port 3106): `runVerificationTests`, `runTenantAuthTests`, `runJourneyTests`, `listTestRuns`, `createDemoTenant`, `seedBusinessData` | All 404. Normal login still 200 and `sessionStatus` → `signed_in: true`; `GET /dashboard` → 200 SPA. |
| `listTestRuns` (flag ON) | 200, 3 runs (22/22, 18/18, 10/10). |
| Login (demo account, top-level body) | 200. `Set-Cookie: session=sess_…; Max-Age=43200; Path=/; Expires=…; HttpOnly; SameSite=Lax` (no `Secure` in dev). Body: `{"expires_at":"…","account":{"id":1,"business_name":"Northwind Outdoors (demo)","email":"demo@northwind.example"}}` — **no `token` field** (grep count 0). |
| Register (new tenant B, top-level body) | 200, same shape, no `token` in body; cookie also `HttpOnly` (confirmed in cookie jar). |
| `sessionStatus` with cookie | `{"signed_in":true,"account":{…},"expires_at":"…"}`. |
| Logout | 200, `Set-Cookie` clearing the session (`Max-Age=0`); subsequent `sessionStatus` → `{"signed_in":false,"account":null,"expires_at":null}`. |
| Wrong-email lookup (`sendCustomerMessage`, store 1, order #1001, `wrong@example.com`) | 200. Reply exactly: "I couldn't verify that order with the details provided. Please check the order number and the email address used at checkout, and try again. If it still doesn't work, I can connect you with the store team." No leaked fields (no tracking number, name, status, or total). |
| Unknown-order lookup (#9999, unknown email) | 200, reply **byte-identical** to the wrong-email reply. |
| Correct-email lookup (#1001, `alex@example.com`) | 200. Reply: "Thanks — I found order #1001. It is on its way with DHL (tracking DHL-884120). Items: Trail Jacket — Forest, size M. Placed on 2026-11-24. Total $129.00. …" — tracking present. |
| Cross-tenant `listOrders` (tenant B cookie, demo store 1) | 403 `{"error":"That store belongs to a different account."}` |
| Same-tenant `listOrders` (tenant B, own store) | 200 `{"orders":[]}` |
| No-cookie `listOrders` | 401 `{"error":"Sign in required."}` |
| Unknown action | 404 `{"error":"Unknown action: nope"}` |
| Zod failure (`listOrders` with `storeId: "abc"`) | 400 `{"error":"Invalid request","issues":[…]}` |
| **Client-style login** (`{"args":{"email":…,"password":…}}`) | **400 `{"error":"Invalid request","issues":[{"path":["email"],"message":"Invalid input: expected string, received undefined"},{"path":["password"],…}]}`** — see F1. |
| **Client-style `createStore`, `listOrders`, `sendCustomerMessage`** | **All 400 `Invalid request`** (required fields reported undefined at top level) — see F1. |

## 5. Findings

### F1 — BLOCKING: client sends `{args:{…}}`, server expects top-level fields

- `client/src/api.ts` line ~375: `body: JSON.stringify({ args: args ?? {} })` for every action.
- `server/src/server.ts`: `def.request.safeParse(body)` validates the whole body against the action's zod schema, with no `args` unwrap.
- Observed over HTTP: client-style login → 400; client-style `createStore` / `listOrders` / `sendCustomerMessage` → 400. Top-level equivalents → 200.
- `client/src/App.tsx` calls the API through this client for sign-in (`api.login`, line 137), registration (line 141), `createStore` (658), `listOrders` (827), `sendCustomerMessage` (1123), etc. — so the shipped merchant console cannot sign in or perform any action with required arguments. Only actions with empty request schemas (`sessionStatus`, `listStores`, `listProspects`, `listTasks`, `listTestRuns`, the `run*Tests` suites) survive the wrapping.
- Neither side is "wrong" in isolation — this is an integration miss between the two agents. Fix on one side only: unwrap `body.args ?? body` in `server.ts`, or send the args top-level in `api.ts`. (Server-side unwrap is the smaller blast radius, since the client and its zod response schemas already assume the `{args}` envelope.)
- Note the suites did not catch this: they run in-process through the same impl functions, not through the client's request envelope.

### F2 — Server cannot boot at all without `DATABASE_URL` (even `/healthz`)

- `server/src/db.ts` throws at import when `DATABASE_URL` is unset, so `node dist/server.js` exits before listening. Verified: no-`DATABASE_URL` boot fails; a dummy (unreachable) `DATABASE_URL` boots fine because the `pg` Pool connects lazily, and `/healthz` answers 200 without any DB query. So the claim "server boots without a DB" is true only in the weak sense "boots with a syntactically-set but unreachable DATABASE_URL". For a Render deploy this means the health check fails until a real `DATABASE_URL` is configured — acceptable if intended, but it is a fail-fast design choice worth recording (SERVER_NOTES.md open question 6 already flags it).

### F3 — Minor: fresh client rebuild is not byte-identical to the committed `client/dist`

- Fresh `npm run build` produced JS byte-identical to the committed `index-BZq8m2eu.js` (398,444 bytes, `cmp` clean) but CSS differs by ~1 KB (fresh 20,713 vs committed 19,689 bytes): the fresh CSS contains 15 extra rules (e.g. `.visible`, `.static`, `.lowercase`, extra `@property` declarations) the committed build lacks. Same Tailwind v4.1.13 in both. Functionally a superset, not a failure — but the committed `dist/` was evidently built from a slightly different tree state than the current sources, so `dist/` should be treated as stale until rebuilt. (The differing filenames are just Vite content hashes.)

### F4 — Minor: client still expects a `token` in register/login responses; server returns none

- `client/src/api.ts` `authResponseSchema` includes a `token` field (CLIENT_NOTES.md: "Response shapes are unchanged, including register/login still returning a token… this client ignores the token"). The server returns only `{expires_at, account}`. Per the client's own comment, a schema mismatch returns the raw payload with a `console.warn` instead of breaking the UI, so this is non-fatal — but the notes disagree with each other about the contract, and the client schema should be updated to match the hardened server response.

### F5 — Notes / non-findings

- The login rate limiter (5 attempts / 15 min per email+IP) counts attempts before request validation, so even the 400 client-style login attempts consume the budget. Not a defect, but it interacts with F1: a broken client burns the lockout budget.
- Operator actions (`listProspects`, `addProspect`, `listCampaignDrafts`, `listTasks`, …) remain unauthenticated, exactly as in the artifact — preserved behaviour, flagged as an open question in SERVER_NOTES.md, not a regression.
- `ENABLE_TEST_ROUTES=1` in production is not blocked by the server (SERVER_NOTES.md open question 2). Verified the flag defaults off and 404s without it.

## 6. BLOCKED (could not verify — needs something not available here)

1. **Live Neon Postgres (TCP).** No Postgres server, `psql`, Docker, or `DATABASE_URL` in this environment. The migration SQL, seed logic, Express app, and all 50 suite cases were verified against PGlite (a real Postgres engine), but the `pg` Pool path in `server/src/db.ts` — real TCP connection, SSL (`?sslmode=require`), Neon connection limits, `max: 10` pool behaviour — was never exercised. The `migrate.ts` CLI (which uses a `pg` Client) was likewise not executed; only the SQL file it reads was executed. First run against Neon must be watched.
2. **Deployed Render service / raw HTTP against the production host.** No deployment exists yet; all HTTP checks were against the local harness build.
3. **Real browser end-to-end.** Subagents have no live browser. The client build/typecheck pass and the server serves the SPA, but no browser sign-in flow was run — and F1 means that flow would currently fail at the first request anyway.
4. **Production cookie (`Secure` flag).** `Secure` is gated on `NODE_ENV=production`; verified absent in dev only. No HTTPS deployment was run.
5. **Concurrent / multi-instance rate limiting.** In-memory limiter is single-process by design; not tested under concurrency.

## 7. Commands run (summary)

```bash
# Assembly (clean copy; never inside port/)
cp -a <port> /tmp/port-build-check && rm -rf /tmp/port-build-check/client/node_modules
cd /tmp/port-build-check && npm ci                      # 180 packages, exit 0
npm run typecheck                                        # 0 errors
npm run build                                            # exit 0; dist/server.js + client/dist
cd /tmp/port-build-check/client && npm run typecheck     # 0 errors
DATABASE_URL=postgres://dummy:dummy@127.0.0.1:1/dummy PORT=3101 node dist/server.js
#   -> /healthz 200 {"ok":true}; GET / 200; GET /dashboard 200; /api/nope 404
env -u DATABASE_URL PORT=3102 node dist/server.js        # throws at import, no boot
# Harness (all in /tmp/port-verify; PGlite 0.3.10 + drizzle-orm 0.45.2)
#   db-shim.mjs (PGlite-backed drizzle db) + loader.mjs (redirect ./db.js -> shim)
#   run-all.mjs: PGlite exec of drizzle/0001_postgres_init.sql, import dist/seed.js,
#   then buildApp(db) + listen. ENABLE_TEST_ROUTES=1 PORT=3105; and flag-off PORT=3106.
#   seed-twice.mjs: same, persistent dataDir, run twice to prove idempotency.
curl -X POST :3105/api/runVerificationTests -d '{"args":{}}'   # 22/22
curl -X POST :3105/api/runTenantAuthTests  -d '{"args":{}}'   # 18/18
curl -X POST :3105/api/runJourneyTests     -d '{"args":{}}'   # 10/10
curl -X POST :3105/api/listTestRuns        -d '{}'            # 3 runs
# Hardening: login/register/logout/cookie checks, wrong vs correct vs unknown
# email lookups, cross-tenant listOrders, removed-action 404s, client-style
# {args:{}} bodies -> 400 (F1); flag-off server -> all test routes 404.
```

No secrets are recorded in this file. The demo password used by the harness was a throwaway value supplied via environment variable to an in-memory test database; it is not reproduced here.

---

## 8. F1 fix — server-side `{args}` unwrap, and re-verification (2026-11-29, ~20:45–21:00 +04)

**Fix agent:** subagent (fix + re-verify only). **Verdict: F1 is FIXED and re-verified over HTTP.** The shipped client can now sign in and perform every action with arguments; top-level (unwrapped) bodies still work. No other finding in this file was touched (F2–F5 stand as written).

### 8.1 The exact change

One file changed as product code: `port/server/src/server.ts`, in the `POST /api/:action` dispatcher only. No client change, no action handler, schema, or auth-logic change. Diff (before → after):

```diff
 // Routes:
 //   POST /api/:action   dispatch to the named action in server/src/actions.ts
+//                       Request body: { args: {...} } (the shipped client
+//                       envelope) or the fields top-level — the dispatcher
+//                       unwraps `args` before zod validation.
 //   GET  /healthz       { ok: true } (no auth, no DB touch)
```

```diff
     // Global API rate limit: 100 requests / 15 min per IP.
     if (!apiLimiter.allow(clientIp(req))) { ... }

+    // The shipped client posts every action as { args: {...} } (see
+    // client/src/api.ts); top-level bodies are also accepted, so unwrap
+    // the envelope here, before validation and before the login limiter
+    // reads the email, and use the args object when the body has one,
+    // otherwise the body itself. This is the one place the envelope is
+    // handled — no handler, schema, or auth logic changes.
+    const rawBody =
+      req.body !== null && typeof req.body === "object" && !Array.isArray(req.body)
+        ? (req.body as Record<string, unknown>)
+        : {};
+    const body =
+      rawBody.args !== null &&
+      typeof rawBody.args === "object" &&
+      !Array.isArray(rawBody.args)
+        ? (rawBody.args as Record<string, unknown>)
+        : rawBody;
+
     // Login-specific limit: 5 attempts / 15 min per (email + IP).
     if (name === "login") {
       const email =
-        typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
+        typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
```

```diff
-    const body =
-      req.body !== null && typeof req.body === "object" && !Array.isArray(req.body)
-        ? (req.body as Record<string, unknown>)
-        : {};
-
     // Resolve the merchant session from the httpOnly cookie only.
```

Notes on the change:

- The unwrap happens before zod validation (`def.request.safeParse(body)` is unchanged and still receives `body`) and before the login limiter reads the email, so a client-style login is now rate-limited per its actual email+IP instead of all sharing the empty-email bucket (the pre-fix behaviour noted in F5).
- A non-object `args` (string, array, null) falls back to the top-level body, so no new failure mode is introduced for malformed envelopes.
- The first edit placed the unwrap after the login limiter, which would have referenced `body` before declaration (TDZ ReferenceError). It was caught by re-reading the file before building and reordered so the unwrap precedes the limiter. The shipped code is the reordered version above.

### 8.2 Rebuild — PASS, zero typecheck errors

`npm ci` was required first: the port root `node_modules` was missing when the build was first attempted (`tsc: not found`), so `npm ci` ran (180 packages, exit 0), then:

- `npm run build` — exit 0. Server `tsc -b` (0 errors) and client `tsc --noEmit` (0 errors) both clean; `npm run typecheck` run separately afterwards — exit 0.
- `dist/` regenerated in place (`dist/server.js` contains the unwrap; `grep -c "rawBody.args"` → 4).
- Client `dist/` regenerated from current sources: `index.html` 0.55 kB, `assets/index-B1vCJnBl.js` 398,444 bytes, `assets/index-CGWGlpLj.css` 20,713 bytes — the CSS is now the fresh-build size from §1/F3 (20,713 bytes), so the ~1 KB stale committed `dist/` noted in F3 is refreshed. The old hashed files (`index-BZq8m2eu.js`, `index-Dcn2M17z.css`) are gone, replaced by the new hashed files.
- Build side effects (from the prescribed build command itself, not product edits): `client/package-lock.json` was touched by the build's `npm --prefix client install` step ("added 3 packages"), and `tsc -b` created `port/tsconfig.tsbuildinfo`. Neither is product code; both are reported here because the task allowed only `server.ts` + regenerated `dist/` as changes.

### 8.3 Re-verification method

Same harness approach as §1–§4, fresh database, all in `/tmp/port-verify-f1` (PGlite 0.3.10 installed only there; nothing added to the port's `package.json`):

- Fresh PGlite dataDir; port's `drizzle/0001_postgres_init.sql` applied verbatim → 17 public tables.
- Port's compiled `dist/seed.js` run (real code, throwaway demo password via env) → `Demo tenant created: demo@northwind.example / Northwind Outdoors (4 demo orders). Business data: +20 prospects, +6 campaign drafts, +12 tasks.`
- `dist/server.js` booted via the same ESM resolve hook redirecting `./db.js` to a PGlite-backed drizzle shim (the one piece of port code not exercised remains `server/src/db.ts` itself — see §6 BLOCKED, unchanged). `ENABLE_TEST_ROUTES=1`, port 3105; flag-off copy on port 3106 from a copy of the same dataDir after the first server stopped.
- Server log: `AI support SaaS listening on port 3105`, `Actions available (41)`.

### 8.4 Results over HTTP — all PASS

| Check | Result |
|---|---|
| (a) Client-style login `{"args":{"email":"demo@northwind.example","password":"<throwaway>"}}` | **200**. Body: `{"expires_at":"2026-11-30T04:47:27.786Z","account":{"id":1,"business_name":"Northwind Outdoors (demo)","email":"demo@northwind.example"}}`. `Set-Cookie` present, exactly one cookie: `HttpOnly` ✓, `SameSite=Lax` ✓, `Max-Age=43200` ✓, `Path=/` ✓, no `Secure` in dev (expected). `"token"` occurrences in the JSON body: **0**. |
| (a, continued) `sessionStatus` with that cookie, client-style body | **200** `{"signed_in":true,"account":{"id":1,…},"expires_at":"2026-11-30T04:47:27.786Z"}`. |
| (b1) Client-style `createStore` `{"args":{"name":"F1 Test Store","domain":"f1-test.example","platform":"manual"}}` | **200**, `{"store":{"id":34,"account_id":1,"name":"F1 Test Store",…,"plan":"starter","plan_price":49,…}}`. |
| (b2) Client-style `listOrders` `{"args":{"storeId":1}}` | **200**, 4 orders returned (#1001–#1004, incl. #1001 `in_transit`, tracking `DHL-884120`). |
| (b3) Client-style `sendCustomerMessage` `{"args":{"storeId":1,"customerName":"Alex Rivers","customerEmail":"alex@example.com","text":"Where is my order #1001?"}}` | **200**, `{"conversation_id":34,…,"reply":"Thanks — I found order #1001. It is on its way with DHL (tracking DHL-884120). Items: Trail Jacket — Forest, size M. Placed on 2026-11-24. Total $129.00. …","status":"resolved","intent":"order_status","approval_id":null}`. |
| (c1) Top-level login `{"email":…,"password":…}` (no `args`) | **200**, same body shape as (a), cookie also set with the same attributes. |
| (c2) Top-level `createStore` | **200**, `{"store":{"id":35,…,"name":"Top Level Store",…}}`. |
| (c3) Top-level `listOrders` `{"storeId":1}` | **200**, same 4 orders as (b2). |
| (c4) Top-level `sendCustomerMessage` | **200**, `{"conversation_id":35,…,"reply":"Thanks — I found order #1001. It is on its way with DHL (tracking DHL-884120). …","status":"resolved",…}`. |
| (d) `runVerificationTests` `{"args":{}}` | **200, 22/22, run_id 1**. |
| (d) `runTenantAuthTests` `{"args":{}}` | **200, 18/18, run_id 2**. |
| (d) `runJourneyTests` `{"args":{}}` | **200, 10/10, run_id 3**. |
| (d) Suites total | **50/50 — same totals as §3, re-executed against the fixed build.** |
| (e) Flag-off server (port 3106, `ENABLE_TEST_ROUTES` unset): `runVerificationTests`, `runTenantAuthTests`, `runJourneyTests`, `listTestRuns`, `createDemoTenant`, `seedBusinessData` | **All 404.** |
| (e) Flag-off server: client-style login | **200** (same body shape as (a)); `sessionStatus` → `signed_in: true`; `GET /dashboard` → 200. |
| SPA | `GET /` → 200, `GET /dashboard` → 200 (flag-on server). |

Harness mistake, recorded honestly: the first flag-off login attempt returned **400** `{"error":"Invalid request","issues":[{"path":["password"],"message":"Too small: expected string to have >=1 characters"}]}` — because the throwaway password environment variable was not set in that shell, so an empty password was sent. The zod issue path was `["password"]` (the email had been read from `args` correctly), confirming the unwrap worked; re-running the identical request with the password set returned **200**. The 400 was my harness error, not a product defect.

### 8.5 What is still NOT verified (unchanged from §6)

- Live Neon Postgres TCP path (`server/src/db.ts`, `pg` Pool, `migrate.ts` CLI) — still only exercised via the PGlite shim.
- Deployed Render service / production host; real browser end-to-end sign-in; production `Secure` cookie flag; concurrent/multi-instance rate limiting.

### 8.6 Commands run (summary)

```bash
cd <port> && npm ci                        # root node_modules was missing; 180 packages, exit 0
npm run build                               # exit 0; server tsc 0 errors, client tsc --noEmit 0 errors, Vite build ok
npm run typecheck                           # exit 0
# Harness (all in /tmp/port-verify-f1; PGlite 0.3.10; loader hook redirects ./db.js -> PGlite shim)
PGLITE_DIR=/tmp/port-verify-f1/pgdata node migrate.mjs        # 17 tables
DEMO_MERCHANT_PASSWORD=<throwaway> PGLITE_DIR=... NODE_PATH=/tmp/port-verify-f1/node_modules \
  node --import ./register.mjs <port>/dist/seed.js            # demo tenant + 4 orders, 20/6/12
ENABLE_TEST_ROUTES=1 PORT=3105 PGLITE_DIR=... NODE_PATH=... \
  node --import ./register.mjs <port>/dist/server.js          # flag-on server
# curl battery: client-style + top-level login/createStore/listOrders/sendCustomerMessage,
# sessionStatus, suites 22/22 + 18/18 + 10/10, GET / and /dashboard
# flag-off server: cp -a pgdata pgdata-off; PORT=3106 (no flag) -> 6 x 404, login 200
```

No secrets are recorded in this file. The demo password used by the harness was a throwaway value supplied via environment variable to an in-memory test database; it is not reproduced here.
