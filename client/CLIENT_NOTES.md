# Client port — CLIENT_NOTES.md

Port of the `standalone-multi-tenant-ai-support-saas` artifact client
(React 19 + TanStack Query + Tailwind v4) to a standalone Vite + React app.
Source artifact (read-only, never edited):
`/home/hatch/workspace/ts-spaces/standalone-multi-tenant-ai-support-saas/`

## What was written

| File | What it is |
|---|---|
| `vite.config.ts` | Vite config: `@vitejs/plugin-react` + `@tailwindcss/vite`, `build.outDir: "dist"`, dev server on :5173 with `/api` proxied to `http://localhost:3000` (the Express server). |
| `index.html` | Plain entry: `<div id="root">` + `<script type="module" src="/src/main.tsx">`. No `data-generated-space-root`, no SDK attributes. |
| `src/main.tsx` | Creates a normal `QueryClient` (no `refetchOnWindowFocus`, one retry) and renders `<App/>` into `#root` under `QueryClientProvider`. No `spaceQueryClient`, no SDK imports. |
| `src/api.ts` | Typed fetch client (see contract below). 41 actions. |
| `src/App.tsx` | The artifact's `App.tsx` (2,108 lines) adapted mechanically — see "How App.tsx was produced". |
| `src/theme.css` | Byte-identical copy of the artifact's `theme.css` (it had no SDK dependencies). |
| `tsconfig.json` | Strict TS config (`strict`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`, `moduleResolution: bundler`, `noEmit`). |
| `package.json` | Same runtime deps as the artifact (react 19.2.5, react-dom 19.2.5, @tanstack/react-query 5.100.10, zod 4.4.3, recharts 2.15.3, lucide-react, tailwindcss 4.1.13, tailwindcss-safe-area 1.3.0) plus Vite dev deps (`vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `typescript`). Scripts: `dev`, `build` (`tsc --noEmit && vite build`), `preview`, `typecheck`. |
| `port-app.py` | The script that produced `src/App.tsx` from the artifact file (reproducible, assertion-checked). Not part of the app bundle. |

Verified 2026-11-29: `npm install` (131 packages, $0, public registry),
`npm run typecheck` passes with zero errors, `npm run build` succeeds
(`dist/index.html` + `dist/assets/index-*.js` 398 kB / 116 kB gzip +
`index-*.css`). `dist/` and `node_modules/` are present in this directory
from that verification run; the server can rebuild with `npm run build`.

## API contract assumed

- Transport: `POST /api/<action>`, JSON body `{ "args": { ... } }`,
  `Content-Type: application/json`, `credentials: "include"`.
- Auth: the merchant session travels in an **httpOnly cookie** set by the
  server at sign-in. The client never sends, stores, or reads a merchant
  session token. Auth state comes from `sessionStatus` on load; sign-out
  calls `logout`.
- Errors: any non-2xx response throws an `Error` whose message is taken from
  the server payload (`error`, `message`, or nested `error.message`), falling
  back to `Request failed (<action>): <status> <statusText>`. The UI already
  renders these via its `ErrorNote` components, exactly as before.
- Responses are validated client-side against zod schemas in `src/api.ts`
  that mirror the artifact server's `server/src/actions.ts` shapes. If a
  response does not match its schema, the raw payload is returned and a
  warning is logged (`console.warn`) instead of breaking the UI — validation
  is a contract check, not a crash vector.
- Request shapes mirror the artifact's zod request schemas **except the
  merchant `token` field, which is dropped from every request** — the server
  reads the session from the cookie instead. Response shapes are unchanged,
  including `register`/`login` still returning `{ token, expires_at, account }`
  (this client ignores the `token` and never stores it).

## Actions covered by `src/api.ts` (41)

`register`, `login`, `logout`, `sessionStatus`, `listStores`, `createStore`,
`updateStoreSettings`, `getDashboard`, `listOrders`, `upsertOrder`,
`deleteOrder`, `listConversations`, `getConversation`, `merchantReply`,
`setConversationStatus`, `listApprovals`, `decideApproval`,
`getStorefrontProfile`, `sendCustomerMessage`, `getWidgetConfig`,
`updateWidgetConfig`, `getConnection`, `recordConnection`,
`disconnectConnection`, `getBilling`, `startTestSubscription`,
`changePlanTest`, `cancelTestSubscription`, `simulateInvoice`,
`getOnboarding`, `setOnboardingStep`, `listProspects`,
`updateProspectStatus`, `addProspect`, `listCampaignDrafts`, `listTasks`,
`updateTaskStatus`, `listTestRuns`, `runVerificationTests`,
`runTenantAuthTests`, `runJourneyTests`.

**Deliberately NOT exposed** (removed server-side in the port):
`createDemoTenant`, `seedBusinessData`.

**Note on the task's action list:** the brief listed 34 actions; this client
also exposes 7 more that `App.tsx` actually calls and that the brief's
"keep every screen and flow identical" requires — `updateStoreSettings`
(store settings form), `getDashboard` (Overview tab), `setConversationStatus`
(Resolve/Reopen), `listTestRuns`, `runVerificationTests`,
`runTenantAuthTests`, `runJourneyTests` (Security & tests tab). If the server
does not publish any of these 7, the corresponding screen will fail at
runtime with a server error message; everything else is unaffected.

## How App.tsx was produced

`port-app.py` applies mechanical, assertion-checked transformations to the
artifact's `App.tsx` and nothing else. Every screen, label, flow, and copy
string is otherwise byte-identical (verified by diff: only the changes below
differ). The transformations:

1. **SDK imports removed**: `SafeAreaTopScrim` (and its one usage in the
   signed-out view) and the `actionFields` macro import (`@hatch/space-sdk/fields`
   with `{ type: "macro" }`) plus the `Actions` type import. All 34
   `{...FIELDS.<action>.<field>}` spreads were deleted — they only supplied
   compile-time field attributes (name/type hints); every input keeps its
   `id`, `value`, `onChange`, and `placeholder`, so behaviour is unchanged.
   If the server ever needs per-field metadata again, that is a server/API
   concern, not a UI one.
2. **Merchant session token removed**: `TOKEN_KEY`, `loadToken()`,
   `saveToken()` and all `window.localStorage` use are gone. The `token`
   prop was removed from all 11 views, `token` was dropped from every API
   call argument and every React Query key, and the `App` shell now derives
   `signedIn` solely from `sessionStatus` (called on load, no token). Sign-in
   / register success now just invalidates the `["session"]` query; sign-out
   calls `logout({})` and clears the query cache. The loading gate is now
   simply `session.isPending`.
3. **Demo-tenant one-tap sign-in removed**: the `createDemoTenant` mutation,
   the "Explore the demo tenant (Northwind Outdoors, test data)" button, and
   its error note are gone, replaced by a one-line note that the passwordless
   demo tenant was removed and registration is the way in.
4. **Operator seed removed**: the one-time `seedBusinessData({})` effect in
   the `App` shell is gone. Consequence: the Pipeline / Readiness tabs show
   empty states until the server seeds prospects, drafts, and tasks itself
   (see open questions).
5. **Security-tab copy updated** (3 bullets + 1 sentence): the bullet claiming
   sessions live in localStorage now states sessions are httpOnly cookies;
   the demo-shortcut bullet now states the shortcut was removed; the two
   "in-process at the action layer" statements now say the suites run
   server-side when invoked through the API. The Report tab's
   "Production launch readiness" task detail still mentions localStorage —
   that text comes from server-seeded task data, not this client.
6. **Name collision fixed**: lucide-react's `Store` icon and the `Store` row
   type collided once the type moved to an `import type` (the artifact's
   local `type Store = ...` alias coexisted with the icon import because a
   local type alias and a value import live in different namespaces; two
   imports of the same name do not). The icon is now imported as
   `Store as StoreIcon` (4 JSX usages renamed); the `Store` type is untouched.

## UI behaviours that could NOT be preserved identically

1. **Demo tenant is gone.** There is no way to explore the console without
   registering. The Northwind Outdoors demo store, its test orders
   (#1001–#1004), its two seeded conversations, and the pending return
   approval for #1004 no longer exist in this client. If the product still
   needs a demo path, the server must provide a seeded demo *account* with a
   real password (or a documented demo login) — that is a server decision.
2. **First load shows empty Pipeline / Readiness tabs** until the server
   seeds operator data (prospects, campaign drafts, tasks). Previously the
   client seeded them itself on first load via `seedBusinessData`.
3. **`actionFields` attributes are gone.** If those spreads carried anything
   user-visible beyond field metadata (they did not, per the SDK's design —
   they mirror action input field names/types), form behaviour is unchanged.
   No input lost an attribute that affects validation; all validation is
   client-side in the form code plus server-side zod.
4. **Safe-area handling**: `SafeAreaTopScrim` (a hosting-chrome shim) is
   removed. The header keeps its `pt-safe` Tailwind class
   (`tailwindcss-safe-area` is still a dependency), so notch/gesture-bar
   insets still apply; the top scrim itself no longer renders. Visually this
   only matters inside the old Muse hosting chrome.
5. **Session restore across reloads** now depends entirely on the cookie the
   server sets (its `HttpOnly`, `Secure`, `SameSite`, `Path`, and expiry
   attributes). Previously a reload restored the session from localStorage
   even if the server cookie had not been set. If the server sets the cookie
   correctly, behaviour is the same or better; if it does not, every reload
   lands on the sign-in screen.

## Deliberately NOT changed

- The **widget conversation access token** (`accessToken` state in
  `CustomerChat`, `access_token` / `access_token_expires_at` in
  `sendCustomerMessage` responses) is **not** a merchant session token: it is
  short-lived, per-conversation, and kept only in React state (never in
  localStorage or any persistent storage). It works exactly as before.
- The Shopify Admin API access token field in Integrations is unchanged
  (password input, sent once, only its fingerprint is stored server-side).
- All copy, prices ($49 / $69 / $79), trial wording, and test-mode billing
  behaviour are unchanged.

## Open questions (for the parent / server agent)

1. **Cookie attributes**: what `Path`, `SameSite`, `Secure`, and expiry does
   the server set on the session cookie? `SameSite=Lax` + `Path=/` is assumed;
   `Secure` is required in production but must be off (or the dev server
   must be HTTPS) for `http://localhost:5173` dev work, or the cookie will
   never be set during development.
2. **Login/register responses**: do they still return `{ token, ... }` in the
   payload while also setting the cookie? This client ignores the token
   either way, but if the server *only* returns the token and does *not* set
   a cookie, sign-in will appear to succeed and then immediately show the
   sign-in screen again.
3. **Error payload shape**: `callAction` reads `error` / `message` /
   `error.message` from non-2xx JSON. If the server uses a different shape
   (e.g. `{ detail }` or plain text), errors will show as
   `Request failed (<action>): <status>` instead of the server's message.
4. **Operator seed**: who seeds prospects (10 verified), campaign drafts (6),
   and tasks (12) now that the client no longer calls `seedBusinessData`?
   Until that happens, Pipeline and Readiness render empty.
5. **The 7 extra actions** (see above): confirm the server publishes
   `updateStoreSettings`, `getDashboard`, `setConversationStatus`,
   `listTestRuns`, `runVerificationTests`, `runTenantAuthTests`,
   `runJourneyTests` under the same names and shapes; the task brief did not
   list them.
6. **Test suites over HTTP**: the suites now run via `POST /api/run*Tests`
   from the browser. They can take seconds and create throwaway tenants —
   confirm the server still allows invoking them from a browser session
   (they were previously in-process calls, so no auth/rate-limit question
   arose).
7. **Production serving**: `vite.config.ts` builds to `dist/`; the Express
   server is expected to serve `dist/` statically and fall back to
   `dist/index.html` for client-side routing (the app has no router today,
   but the fallback keeps deep links working). The dev proxy (`/api` →
   `localhost:3000`) is dev-only.
