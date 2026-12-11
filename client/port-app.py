#!/usr/bin/env python3
"""Port App.tsx from the Muse artifact runtime to the standalone Vite client.

Mechanical, auditable transformations only:
  * drop all @hatch/space-sdk imports (SafeAreaTopScrim, actionFields macro)
  * drop the localStorage merchant-token helpers; auth is cookie-based
  * drop the passwordless demo-tenant sign-in (createDemoTenant removed)
  * drop the one-time seedBusinessData effect (removed server-side)
  * remove the `token` prop / `token` argument threading (server reads the
    session from the httpOnly cookie); widget conversation access tokens
    (in-memory React state in CustomerChat) are untouched
  * update the two Security-tab bullets that described localStorage sessions
    and the demo-tenant shortcut
Everything else (screens, labels, flows, copy) is copied byte-for-byte.
"""
import re
import sys

SRC = "/home/hatch/workspace/ts-spaces/standalone-multi-tenant-ai-support-saas/client/src/App.tsx"
DST = "/home/hatch/workspace/goals/autonomous-ai-business-shopify-support-agent/port/client/src/App.tsx"

s = open(SRC, encoding="utf-8").read()
orig_len = len(s)

def rep(old: str, new: str, count: int = 1) -> None:
    global s
    assert s.count(old) == count, f"expected {count}x {old[:80]!r}, found {s.count(old)}"
    s = s.replace(old, new)

def rep_re(pattern: str, new: str, expect: int | None = None, flags: int = 0) -> None:
    global s
    s, n = re.subn(pattern, new, s, flags=flags)
    if expect is not None:
        assert n == expect, f"pattern {pattern!r}: expected {expect} replacements, got {n}"

# --- 1. SDK imports -------------------------------------------------------
rep('import { SafeAreaTopScrim } from "@hatch/space-sdk/client";\n', "")
rep(
    'import { api, type ApiResponse } from "./api";\n'
    'import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };\n'
    'import type { Actions } from "../../server/src/actions";\n'
    "\n"
    "const FIELDS = actionFields<typeof Actions>();\n",
    'import { api } from "./api";\n'
    'import type { Approval, Conversation, Order, Prospect, Store, SuiteResult } from "./api";\n',
)

# --- 1b. `Store` collision: lucide-react exports a `Store` icon component
#         and ./api exports a `Store` row type. Alias the icon; the type
#         keeps its name so every `stores: Store[]` annotation is untouched.
rep("Store,\nUserCheck,", "Store as StoreIcon,\nUserCheck,")
rep_re(r"<Store size=", "<StoreIcon size=", expect=5)  # 4 live + 1 in the demo button removed later

# --- 2. localStorage token helpers + ApiResponse type aliases --------------
rep(
    """// ---------------------------------------------------------------------------
// Session token handling (browser local storage; server stores only a hash)
// ---------------------------------------------------------------------------

const TOKEN_KEY = "saas_merchant_token";

function loadToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function saveToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable — session lasts for this view only */
  }
}

type Store = ApiResponse<typeof api, "listStores">["stores"][number];
type Conversation = ApiResponse<typeof api, "listConversations">["conversations"][number];
type Approval = ApiResponse<typeof api, "listApprovals">["approvals"][number];
type Order = ApiResponse<typeof api, "listOrders">["orders"][number];
type Prospect = ApiResponse<typeof api, "listProspects">["prospects"][number];
type SuiteResult = ApiResponse<typeof api, "runVerificationTests">;
""",
    """// ---------------------------------------------------------------------------
// Merchant auth (httpOnly cookie)
// ---------------------------------------------------------------------------
// The merchant session lives in an httpOnly cookie set by the server at
// sign-in. This client never sees, stores, or sends a session token: auth
// state comes from `sessionStatus` on load, and sign-out calls `logout`.
// (The widget conversation access token is different — it is short-lived,
// per-conversation, and kept only in React state in CustomerChat.)
""",
)

# --- 3. actionFields spreads (compile-time field attributes; inputs keep
#        their id / value / onChange / placeholder) -------------------------
rep_re(r" ?\{\.\.\.FIELDS\.[A-Za-z]+\.[A-Za-z]+\}", "")  # 34 spreads; final banned-string check enforces zero left
s = re.sub(r"[ \t]+$", "", s, flags=re.M)  # tidy lines left blank by the above

# --- 4. SafeAreaTopScrim usage (hosting-chrome shim; not needed standalone)
rep('        <SafeAreaTopScrim backgroundColor="var(--bg)" />\n', "")

# --- 5. AuthScreen: onSignedIn no longer receives a token ------------------
rep(
    "function AuthScreen({ onSignedIn }: { onSignedIn: (token: string) => void }) {",
    "function AuthScreen({ onSignedIn }: { onSignedIn: () => void }) {",
)
rep("    onSuccess: (r) => onSignedIn(r.token),\n", "    onSuccess: () => onSignedIn(),\n", count=3)  # login, register, demo (demo block removed next)

# --- 6. Demo-tenant one-tap sign-in (createDemoTenant removed server-side) -
rep(
    """  const demo = useMutation({
    mutationFn: async () => await api.createDemoTenant({}),
    onSuccess: () => onSignedIn(),
  });

""",
    "",
)
rep(
    """      <button
        type="button"
        className={`${ghostBtn} mt-4 w-full`}
        disabled={demo.isPending}
        onClick={() => demo.mutate()}
      >
        {demo.isPending ? <Loader2 size={16} className="animate-spin" /> : <StoreIcon size={16} />}
        Explore the demo tenant (Northwind Outdoors, test data)
      </button>
      <ErrorNote error={demo.error} />
""",
    """      <p className="mt-4 text-center text-xs leading-relaxed text-[var(--dim)]">
        There is no demo sign-in: the passwordless demo tenant was removed in
        the standalone port. Register a merchant account to explore the console.
      </p>
""",
)

# --- 7. Remove the `token` prop from every view ----------------------------
rep("function ApprovalsView({ token }: { token: string }) {", "function ApprovalsView() {")
rep_re(r"\{ token, ", "{ ")            # destructured props: { token, stores, ... } -> { stores, ... }
rep_re(r"^  token: string;\n", "", flags=re.M)  # prop-type lines
rep_re(r"\{ token: string; ", "{ ")  # inline prop types: { token: string; focusId } -> { focusId }
rep_re(r" token=\{token\}", "")        # JSX: <X token={token} ... />

# --- 8. Remove `token` from every api call + query key ---------------------
rep_re(r"\{ token, ", "{ ")            # api.foo({ token, ... }) -> api.foo({ ... })
rep_re(r"\{ token \}", "{}")            # api.foo({ token }) -> api.foo({})
rep_re(r"\{\n\s+token,\n", "{\n")  # multi-line call objects with `token,` on its own line
rep_re(r", token\]", "]")             # query keys: ["x", token] / ["x", token, y] handled below
rep_re(r", token,", ",")
rep("api.sessionStatus({ token: token ?? undefined })", "api.sessionStatus({})")
rep("api.listStores({ token: token ?? undefined })", "api.listStores({})")
rep('api.logout({ token: token ?? "" })', "api.logout({})")

# --- 9. App shell: cookie-based session ------------------------------------
rep(
    "  const [token, setToken] = useState<string | null>(() => loadToken());\n",
    "",
)
rep(
    """  const session = useQuery({
    queryKey: ["session"],
    queryFn: () => api.sessionStatus({}),
    enabled: token !== null,
  });
  const signedIn = token !== null && session.data?.signed_in === true;
""",
    """  const session = useQuery({
    queryKey: ["session"],
    queryFn: () => api.sessionStatus({}),
  });
  const signedIn = session.data?.signed_in === true;
""",
)
rep(
    """  const storesQuery = useQuery({
    queryKey: ["stores"],
    queryFn: () => api.listStores({}),
    enabled: signedIn,
  });
""",
    """  const storesQuery = useQuery({
    queryKey: ["stores"],
    queryFn: () => api.listStores({}),
    enabled: signedIn,
  });
""",
)
# remove the one-time operator seed effect (seedBusinessData removed server-side)
seed_start = s.index("  // One-time operator seed (prospects, drafts, tasks). Guarded server-side.")
seed_end = s.index("  }, [queryClient]);\n", seed_start) + len("  }, [queryClient]);\n")
s = s[:seed_start] + s[seed_end:]
rep(
    """  const onSignedIn = (t: string) => {
    saveToken(t);
    setToken(t);
    setTab("dashboard");
  };
""",
    """  const onSignedIn = () => {
    queryClient.invalidateQueries({ queryKey: ["session"] });
    setTab("dashboard");
  };
""",
)
rep(
    """  const logout = useMutation({
    mutationFn: async () => await api.logout({}),
    onSettled: () => {
      saveToken(null);
      setToken(null);
      setStoreId(null);
      queryClient.clear();
    },
  });
""",
    """  const logout = useMutation({
    mutationFn: async () => await api.logout({}),
    onSettled: () => {
      setStoreId(null);
      queryClient.clear();
    },
  });
""",
)
rep("  if (token !== null && session.isPending) {", "  if (session.isPending) {")
rep("  if (!token) return null;\n\n", "")

# --- 10. Security-tab copy: localStorage + demo shortcut are gone ----------
rep(
    "<li>Session tokens live in browser local storage (an XSS on the merchant's own device could expose one). Production hardening — httpOnly cookies or platform-embedded session exchange — is a pre-launch task.</li>",
    "<li>Merchant sessions are issued as httpOnly cookies (the standalone port's hardening): the browser never exposes the session token to page JavaScript, so an XSS on the merchant's own device cannot steal it the way a localStorage token could. Cookie flags and edge rate limiting are still pre-launch items to confirm on the production host.</li>",
)
rep(
    "<li>The demo-tenant shortcut mints a session without a password — acceptable only because the demo tenant holds flagged test data; it must not exist for real tenants, and it doesn't: registration is the only other path in.</li>",
    "<li>The passwordless demo-tenant shortcut from the artifact was removed in this port: registration is the only way in, and there is no demo tenant to mint a session for.</li>",
)
rep(
    "They run <em>in-process at the action layer</em>, not over\n            raw HTTP, and not against a live Shopify store — no such test has been run, and none is\n            claimed.",
    "They run server-side when invoked through the API (not from a browser-driven or external HTTP harness), and not against a live Shopify store — no such test has been run, and none is claimed.",
)
rep(
    "<li>Suites run in-process against the action layer; there is no raw-HTTP or browser-driven penetration test in this environment.</li>",
    "<li>Suites run server-side through the API; there is no raw-HTTP or browser-driven penetration test in this environment.</li>",
)

# --- 11. Safety nets --------------------------------------------------------
for banned in [
    "space-sdk",
    "window.localStorage",
    "window.sessionStorage",
    "createDemoTenant",
    "seedBusinessData",
    "FIELDS",
    "SafeAreaTopScrim",
    "loadToken",
    "saveToken",
    "TOKEN_KEY",
    "ApiResponse",
    "from \"../../server",
]:
    assert banned not in s, f"leftover banned string: {banned}"
assert "api." in s
# merchant session token must never be threaded through props/calls anymore
assert not re.search(r"\btoken: string\b", s), "leftover `token: string` prop type"
assert not re.search(r"\{ token[,\}]", s), "leftover `{ token ... }` destructure/call"
assert not re.search(r"token=\{token\}", s), "leftover token={token} prop"
assert "onSignedIn(r.token)" not in s
assert "sessionStatus({})" in s and "logout({})" in s
# widget conversation access tokens (in-memory state) must survive
assert "accessToken" in s and "setAccessToken(r.access_token)" in s

open(DST, "w", encoding="utf-8").write(s)
print(f"ported App.tsx: {orig_len} -> {len(s)} bytes")
print("all assertions passed")
