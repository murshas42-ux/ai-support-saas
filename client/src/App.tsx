import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
AlertTriangle,
ArrowRight,
BarChart3,
Building2,
CheckCircle2,
ClipboardList,
CreditCard,
FileText,
Inbox,
Link2,
Loader2,
Lock,
LogOut,
MessageSquare,
Package,
Rocket,
Send,
Settings,
ShieldCheck,
ShieldX,
Store as StoreIcon,
UserCheck,
Users,
XCircle,
} from "lucide-react";
import { api } from "./api";
import type { Approval, Conversation, Order, Prospect, Store, SuiteResult } from "./api";

// ---------------------------------------------------------------------------
// Merchant auth (httpOnly cookie)
// ---------------------------------------------------------------------------
// The merchant session lives in an httpOnly cookie set by the server at
// sign-in. This client never sees, stores, or sends a session token: auth
// state comes from `sessionStatus` on load, and sign-out calls `logout`.
// (The widget conversation access token is different — it is short-lived,
// per-conversation, and kept only in React state in CustomerChat.)

// ---------------------------------------------------------------------------
// Small UI primitives
// ---------------------------------------------------------------------------

function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={`rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] ${className}`}
    >
      {children}
    </section>
  );
}

function SectionTitle({ icon, title, sub }: { icon: ReactNode; title: string; sub?: string }) {
  return (
    <div className="mb-3 flex items-start gap-2.5">
      <span className="mt-0.5 text-[var(--accent)]">{icon}</span>
      <div>
        <h2 className="text-base font-semibold leading-tight text-[var(--text)]">{title}</h2>
        {sub ? <p className="mt-0.5 text-sm text-[var(--dim)]">{sub}</p> : null}
      </div>
    </div>
  );
}

function Badge({ tone, children }: { tone: "ok" | "warn" | "bad" | "dim" | "accent"; children: ReactNode }) {
  const tones: Record<string, string> = {
    ok: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
    warn: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
    bad: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
    dim: "bg-[var(--surface-alt)] text-[var(--dim)]",
    accent: "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200",
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

function statusTone(status: string): "ok" | "warn" | "bad" | "dim" | "accent" {
  switch (status) {
    case "resolved":
    case "approved":
    case "connected":
    case "done":
      return "ok";
    case "escalated":
    case "denied":
      return "bad";
    case "awaiting_approval":
    case "pending":
    case "in_progress":
      return "warn";
    case "blocked":
      return "bad";
    default:
      return "dim";
  }
}

function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : String(error);
  return (
    <p role="alert" className="mt-2 flex items-start gap-1.5 text-sm text-[var(--danger)]">
      <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {message}
    </p>
  );
}

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

const inputCls =
  "w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--dim)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]";
const labelCls = "mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--dim)]";
const primaryBtn =
  "inline-flex items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-2 text-sm font-medium text-[var(--accent-ink)] disabled:opacity-50";
const ghostBtn =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--text)] disabled:opacity-50";

// ---------------------------------------------------------------------------
// Auth screen
// ---------------------------------------------------------------------------

function AuthScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState("");

  const login = useMutation({
    mutationFn: async () => await api.login({ email, password }),
    onSuccess: () => onSignedIn(),
  });
  const register = useMutation({
    mutationFn: async () => await api.register({ businessName, email, password }),
    onSuccess: () => onSignedIn(),
  });
  const submit = () => {
    setFormError("");
    if (!email.trim() || !password) {
      setFormError("Enter your email and password.");
      return;
    }
    if (mode === "register") {
      if (!businessName.trim()) {
        setFormError("Enter your business name.");
        return;
      }
      if (password.length < 12 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        setFormError("Password must be at least 12 characters and include both letters and numbers.");
        return;
      }
      register.mutate();
    } else {
      login.mutate();
    }
  };

  return (
    <div className="mx-auto w-full max-w-md px-4 pb-10 pt-8">
      <p className="mono text-xs uppercase tracking-widest text-[var(--accent)]">Standalone SaaS · Multi-tenant</p>
      <h1 className="mt-2 text-2xl font-bold leading-snug text-[var(--text)]">
        AI customer support for independent stores — one product, every tenant isolated.
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
        Merchants register, add their stores, and the agent answers order-status, shipping,
        returns and policy questions — only after verifying the customer's email. Refunds,
        returns and cancellations are recorded for merchant approval; the agent never
        changes an order or moves money.
      </p>

      <Panel className="mt-6 p-4">
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-md bg-[var(--surface-alt)] p-1" role="tablist" aria-label="Sign in or register">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            className={`rounded px-3 py-1.5 text-sm font-medium ${mode === "login" ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--dim)]"}`}
            onClick={() => setMode("login")}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            className={`rounded px-3 py-1.5 text-sm font-medium ${mode === "register" ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--dim)]"}`}
            onClick={() => setMode("register")}
          >
            Register
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {mode === "register" ? (
            <div className="mb-3">
              <label className={labelCls} htmlFor="business-name">Business name</label>
              <input
                id="business-name"
                className={inputCls}
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Northwind Outdoors"

                autoComplete="organization"
              />
            </div>
          ) : null}
          <div className="mb-3">
            <label className={labelCls} htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              className={inputCls}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@yourstore.com"

              autoComplete="email"
            />
          </div>
          <div className="mb-4">
            <label className={labelCls} htmlFor="auth-password">Password</label>
            {mode === "register" ? (
              <input
                id="auth-password"
                type="password"
                className={inputCls}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="12+ characters, letters and numbers"

                autoComplete="new-password"
              />
            ) : (
              <input
                id="auth-password"
                type="password"
                className={inputCls}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"

                autoComplete="current-password"
              />
            )}
          </div>
          {formError ? <ErrorNote error={new Error(formError)} /> : null}
          <ErrorNote error={login.error ?? register.error} />
          <button type="submit" className={`${primaryBtn} w-full`} disabled={login.isPending || register.isPending}>
            {login.isPending || register.isPending ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
            {mode === "register" ? "Create merchant account" : "Sign in"}
          </button>
        </form>
        <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed text-[var(--dim)]">
          <ShieldCheck size={13} className="mt-0.5 shrink-0" />
          Passwords are stored as salted PBKDF2 hashes; sessions are 256-bit tokens stored
          hash-only server-side and scoped to your account's stores. Sign-in locks for
          15 minutes after 5 failed attempts.
        </p>
      </Panel>

      <p className="mt-4 text-center text-xs leading-relaxed text-[var(--dim)]">
        There is no demo sign-in: the passwordless demo tenant was removed in
        the standalone port. Register a merchant account to explore the console.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dashboard (operations board)
// ---------------------------------------------------------------------------

function DashboardView({ stores, onOpenConversation }: {
  stores: Store[];
  onOpenConversation: (id: number) => void;
}) {
  const dash = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.getDashboard({}),
  });
  if (dash.isPending) return <p className="py-8 text-center text-sm text-[var(--dim)]">Loading the operations board…</p>;
  if (dash.error) return <ErrorNote error={dash.error} />;
  const d = dash.data;
  const stats: Array<{ label: string; value: string; icon: ReactNode }> = [
    { label: "Stores (tenants' workspaces)", value: String(d.stores), icon: <StoreIcon size={15} /> },
    { label: "Conversations", value: String(d.conversations), icon: <MessageSquare size={15} /> },
    { label: "Resolved by agent", value: String(d.resolved), icon: <CheckCircle2 size={15} /> },
    { label: "Resolution rate", value: `${d.resolution_rate}%`, icon: <BarChart3 size={15} /> },
    { label: "Escalated to humans", value: String(d.escalated), icon: <UserCheck size={15} /> },
    { label: "Est. minutes saved", value: String(d.minutes_saved), icon: <Rocket size={15} /> },
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {stats.map((s) => (
          <Panel key={s.label} className="p-3">
            <p className="flex items-center gap-1.5 text-xs text-[var(--dim)]">{s.icon}{s.label}</p>
            <p className="mono mt-1 text-2xl font-semibold text-[var(--text)]">{s.value}</p>
          </Panel>
        ))}
      </div>

      <Panel className="p-4">
        <SectionTitle
          icon={<Inbox size={18} />}
          title="Needs your attention"
          sub="Escalated conversations and chats waiting on an approval decision, across all your stores."
        />
        {d.attention.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">Nothing is waiting. Escalations and approval-waiting chats will appear here.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {d.attention.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 py-2.5 text-left"
                  onClick={() => onOpenConversation(c.id)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-[var(--text)]">
                      {c.customer_name || c.customer_email || "Customer"} · {c.store_name}
                    </span>
                    <span className="block text-xs text-[var(--dim)]">
                      intent: {c.intent} · failed verifications: {c.failed_verifications}
                    </span>
                  </span>
                  <Badge tone={statusTone(c.status)}>{c.status.replace("_", " ")}</Badge>
                  <ArrowRight size={15} className="text-[var(--dim)]" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {d.pending_approvals > 0 ? (
          <p className="mt-2 text-sm font-medium text-[var(--warn)]">
            {d.pending_approvals} approval{d.pending_approvals === 1 ? "" : "s"} pending — decide them in the Approvals tab.
          </p>
        ) : null}
      </Panel>

      <Panel className="p-4">
        <SectionTitle
          icon={<BarChart3 size={18} />}
          title="Usage vs plan caps (this month)"
          sub={`Estimated agent running cost so far: $${d.est_cost_usd.toFixed(3)}. Test conversations are excluded.`}
        />
        {d.usage.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No stores yet — add one in the Stores tab.</p>
        ) : (
          <ul className="space-y-3">
            {d.usage.map((u) => (
              <li key={u.store_id}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-medium text-[var(--text)]">{u.store_name}</span>
                  <span className="mono text-xs text-[var(--dim)]">{u.used} / {u.cap} conversations</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--surface-alt)]" role="progressbar" aria-valuenow={u.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Usage for ${u.store_name}`}>
                  <div
                    className={`h-full rounded-full ${u.pct >= 90 ? "bg-[var(--danger)]" : u.pct >= 70 ? "bg-[var(--warn)]" : "bg-[var(--accent)]"}`}
                    style={{ width: `${u.pct}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {stores.length === 0 ? (
        <p className="text-sm text-[var(--dim)]">Tip: create your first store in the Stores tab, set its policies, add an order, then try the customer widget.</p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Conversations + transcript
// ---------------------------------------------------------------------------

function ConversationsView({ focusId }: { focusId: number | null }) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<number | null>(focusId);
  const [reply, setReply] = useState("");
  useEffect(() => {
    if (focusId) setSelected(focusId);
  }, [focusId]);

  const list = useQuery({
    queryKey: ["conversations", statusFilter],
    queryFn: () => api.listConversations({ status: statusFilter, limit: 60 }),
  });
  const detail = useQuery({
    queryKey: ["conversation", selected],
    queryFn: () => api.getConversation({ conversationId: selected ?? 0 }),
    enabled: selected !== null,
  });
  const replyMut = useMutation({
    mutationFn: async () => await api.merchantReply({ conversationId: selected ?? 0, body: reply }),
    onSuccess: () => {
      setReply("");
      queryClient.invalidateQueries({ queryKey: ["conversation"] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
  const statusMut = useMutation({
    mutationFn: async (status: "open" | "resolved" | "escalated") =>
      await api.setConversationStatus({ conversationId: selected ?? 0, status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["conversation"] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-[var(--dim)]" htmlFor="conv-filter">Status</label>
        <select
          id="conv-filter"
          className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All</option>
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
          <option value="escalated">Escalated</option>
          <option value="awaiting_approval">Awaiting approval</option>
        </select>
      </div>
      {list.isPending ? <p className="text-sm text-[var(--dim)]">Loading conversations…</p> : null}
      <ErrorNote error={list.error} />
      {list.data && list.data.conversations.length === 0 ? (
        <Panel className="p-4">
          <p className="text-sm text-[var(--dim)]">
            No conversations yet. They appear when a customer uses the widget on one of your stores —
            try it yourself in the Widget tab.
          </p>
        </Panel>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel className="max-h-[70vh] overflow-y-auto p-2">
          <ul className="divide-y divide-[var(--border)]">
            {(list.data?.conversations ?? []).map((c: Conversation) => (
              <li key={c.id}>
                <button
                  type="button"
                  className={`w-full rounded-md px-2 py-2.5 text-left ${selected === c.id ? "bg-[var(--surface-alt)]" : ""}`}
                  onClick={() => setSelected(c.id)}
                  aria-label={`Open conversation with ${c.customer_name || c.customer_email || "customer"} at ${c.store_name}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-[var(--text)]">
                      {c.customer_name || c.customer_email || "Customer"}
                    </span>
                    <Badge tone={statusTone(c.status)}>{c.status.replace("_", " ")}</Badge>
                  </span>
                  <span className="mt-0.5 block text-xs text-[var(--dim)]">
                    {c.store_name} · {c.intent} · updated {new Date(c.updated_at).toLocaleString()}
                    {c.is_test ? " · test" : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel className="p-4">
          {selected === null ? (
            <p className="text-sm text-[var(--dim)]">Select a conversation to read the transcript and reply as the store team.</p>
          ) : detail.isPending ? (
            <p className="text-sm text-[var(--dim)]">Loading transcript…</p>
          ) : detail.error ? (
            <ErrorNote error={detail.error} />
          ) : detail.data ? (
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  {detail.data.conversation.customer_name || detail.data.conversation.customer_email || "Customer"}
                </h3>
                <Badge tone={statusTone(detail.data.conversation.status)}>
                  {detail.data.conversation.status.replace("_", " ")}
                </Badge>
                <span className="text-xs text-[var(--dim)]">{detail.data.conversation.store_name}</span>
                <span className="ml-auto flex gap-1.5">
                  <button type="button" className={ghostBtn} onClick={() => statusMut.mutate("resolved")} disabled={statusMut.isPending}>Resolve</button>
                  <button type="button" className={ghostBtn} onClick={() => statusMut.mutate("open")} disabled={statusMut.isPending}>Reopen</button>
                </span>
              </div>
              <ErrorNote error={statusMut.error} />
              <div className="max-h-[46vh] space-y-2 overflow-y-auto pr-1">
                {detail.data.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`max-w-[88%] rounded-lg px-3 py-2 text-sm leading-relaxed ${
                      m.sender === "customer"
                        ? "bg-[var(--surface-alt)] text-[var(--text)]"
                        : m.sender === "agent"
                          ? "ml-auto bg-teal-50 text-teal-950 dark:bg-teal-950 dark:text-teal-50"
                          : m.sender === "merchant"
                            ? "ml-auto bg-amber-50 text-amber-950 dark:bg-amber-950 dark:text-amber-50"
                            : "mx-auto bg-[var(--surface-alt)] text-center text-xs text-[var(--dim)]"
                    }`}
                  >
                    <p className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide opacity-70">
                      {m.sender === "agent" ? "Agent" : m.sender === "merchant" ? "Store team (you)" : m.sender}
                    </p>
                    <p className="whitespace-pre-wrap">{m.body}</p>
                  </div>
                ))}
              </div>
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (reply.trim()) replyMut.mutate();
                }}
              >
                <label className="sr-only" htmlFor="merchant-reply">Reply as the store team</label>
                <input
                  id="merchant-reply"
                  className={inputCls}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Reply as the store team…"

                />
                <button type="submit" className={primaryBtn} disabled={replyMut.isPending || !reply.trim()} aria-label="Send merchant reply">
                  <Send size={15} />
                </button>
              </form>
              <ErrorNote error={replyMut.error} />
            </div>
          ) : null}
        </Panel>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Approvals
// ---------------------------------------------------------------------------

function ApprovalsView() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("pending");
  const list = useQuery({
    queryKey: ["approvals", filter],
    queryFn: () => api.listApprovals({ status: filter }),
  });
  const decide = useMutation({
    mutationFn: async (args: { id: number; decision: "approved" | "denied" }) =>
      await api.decideApproval({ approvalId: args.id, decision: args.decision }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["approvals"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
  return (
    <div className="space-y-4">
      <SectionTitle
        icon={<ClipboardList size={18} />}
        title="Approval queue"
        sub="The agent records refund, return and cancellation requests only after verifying the customer's email. Nothing is actioned until you decide — and deciding here still never moves money or changes an order; it records your decision and tells the customer."
      />
      <div className="flex gap-2" role="tablist" aria-label="Approval filter">
        {(["pending", "approved", "denied", "all"] as const).map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${filter === f ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"}`}
            onClick={() => setFilter(f)}
          >
            {f[0]?.toUpperCase()}{f.slice(1)}
          </button>
        ))}
      </div>
      <ErrorNote error={list.error ?? decide.error} />
      {list.isPending ? <p className="text-sm text-[var(--dim)]">Loading approvals…</p> : null}
      {list.data && list.data.approvals.length === 0 ? (
        <Panel className="p-4"><p className="text-sm text-[var(--dim)]">No {filter === "all" ? "" : filter} requests.</p></Panel>
      ) : null}
      <div className="space-y-2">
        {(list.data?.approvals ?? []).map((a: Approval) => (
          <Panel key={a.id} className="p-4">
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--text)]">
                  {a.type.replace("_request", "").replace("_", " ")} request · order <span className="mono">#{a.order_number ?? "—"}</span>
                </p>
                <p className="mt-0.5 text-sm text-[var(--dim)]">{a.summary}</p>
                <p className="mono mt-1 text-xs text-[var(--dim)]">
                  {a.store_name} · {a.customer_email} · {new Date(a.created_at).toLocaleString()}{a.is_test ? " · test data" : ""}
                </p>
              </div>
              <Badge tone={statusTone(a.status)}>{a.status}</Badge>
            </div>
            {a.status === "pending" ? (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  className={primaryBtn}
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: a.id, decision: "approved" })}
                >
                  <CheckCircle2 size={15} /> Approve
                </button>
                <button
                  type="button"
                  className={ghostBtn}
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: a.id, decision: "denied" })}
                >
                  <XCircle size={15} /> Deny
                </button>
              </div>
            ) : null}
          </Panel>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stores: create, settings/policies, orders
// ---------------------------------------------------------------------------

function StoresView({ stores, storeId, setStoreId }: {
  stores: Store[];
  storeId: number | null;
  setStoreId: (id: number | null) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [platform, setPlatform] = useState<"shopify" | "woocommerce" | "other" | "manual">("manual");
  const [createError, setCreateError] = useState("");
  const store = stores.find((s) => s.id === storeId) ?? null;

  const create = useMutation({
    mutationFn: async () => await api.createStore({ name, domain, platform }),
    onSuccess: (r) => {
      setName("");
      setDomain("");
      setStoreId(r.store.id);
      queryClient.invalidateQueries({ queryKey: ["stores"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  return (
    <div className="space-y-4">
      <Panel className="p-4">
        <SectionTitle icon={<StoreIcon size={18} />} title="Your stores" sub="Each store is a workspace inside your tenant account. Other merchants can never see or touch them — isolation is enforced server-side on every request." />
        {stores.length === 0 ? (
          <p className="mb-3 text-sm text-[var(--dim)]">No stores yet. Create your first one below.</p>
        ) : (
          <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Select a store">
            {stores.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={storeId === s.id}
                className={`rounded-md px-3 py-2 text-left text-sm ${storeId === s.id ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"}`}
                onClick={() => setStoreId(s.id)}
              >
                <span className="block font-medium">{s.name}{s.is_demo ? " (demo)" : ""}</span>
                <span className={`block text-xs ${storeId === s.id ? "opacity-80" : "text-[var(--dim)]"}`}>
                  {s.platform} · {s.plan} · cap {s.monthly_cap}/mo
                </span>
              </button>
            ))}
          </div>
        )}
        <form
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            setCreateError("");
            if (!name.trim()) {
              setCreateError("Give the store a name.");
              return;
            }
            create.mutate();
          }}
        >
          <div>
            <label className={labelCls} htmlFor="store-name">Store name</label>
            <input id="store-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="My Store" />
          </div>
          <div>
            <label className={labelCls} htmlFor="store-domain">Domain (optional)</label>
            <input id="store-domain" className={inputCls} value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="mystore.com" />
          </div>
          <div>
            <label className={labelCls} htmlFor="store-platform">Platform</label>
            <select
              id="store-platform"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm text-[var(--text)]"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as typeof platform)}
            >
              <option value="manual">Manual / other</option>
              <option value="shopify">Shopify</option>
              <option value="woocommerce">WooCommerce</option>
              <option value="other">Other platform</option>
            </select>
          </div>
          <button type="submit" className={primaryBtn} disabled={create.isPending}>
            {create.isPending ? <Loader2 size={15} className="animate-spin" /> : <StoreIcon size={15} />} Add store
          </button>
        </form>
        {createError ? <ErrorNote error={new Error(createError)} /> : null}
        <ErrorNote error={create.error} />
      </Panel>

      {store ? (
        <>
          <StoreSettingsForm key={`settings-${store.id}`} store={store} />
          <OrdersPanel key={`orders-${store.id}`} store={store} />
          <OnboardingPanel key={`onboarding-${store.id}`} store={store} />
        </>
      ) : null}
    </div>
  );
}

function StoreSettingsForm({ store }: { store: Store }) {
  const queryClient = useQueryClient();
  const [plan, setPlan] = useState(store.plan);
  const [windowDays, setWindowDays] = useState(String(store.returns_window_days));
  const [returnsPolicy, setReturnsPolicy] = useState(store.returns_policy);
  const [refundPolicy, setRefundPolicy] = useState(store.refund_policy);
  const [shippingPolicy, setShippingPolicy] = useState(store.shipping_policy);
  const [supportEmail, setSupportEmail] = useState(store.support_email);
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: async () =>
      await api.updateStoreSettings({
        storeId: store.id,
        plan: plan as "starter" | "growth",
        returnsWindowDays: Number(windowDays) || 0,
        returnsPolicy,
        refundPolicy,
        shippingPolicy,
        supportEmail,
      }),
    onSuccess: () => {
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ["stores"] });
    },
  });
  return (
    <Panel className="p-4">
      <SectionTitle icon={<Settings size={18} />} title={`Settings & policies — ${store.name}`} sub="The agent answers policy questions from exactly this text. Leave a policy blank and it falls back to a careful default that never invents terms." />
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setSaved(false);
          save.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={labelCls} htmlFor="plan-select">Plan</label>
            <select id="plan-select" className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm text-[var(--text)]" value={plan} onChange={(e) => setPlan(e.target.value)}>
              <option value="starter">Starter — $49/mo · 300 conversations</option>
              <option value="growth">Growth — $79/mo ($69 annual) · 1,000 conversations</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="returns-window">Returns window (days)</label>
            <input id="returns-window" className={inputCls} value={windowDays} onChange={(e) => setWindowDays(e.target.value)} />
          </div>
          <div>
            <label className={labelCls} htmlFor="support-email">Support email</label>
            <input id="support-email" className={inputCls} value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} placeholder="support@mystore.com" />
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="returns-policy">Returns policy (agent's exact words)</label>
          <textarea id="returns-policy" className={inputCls} rows={3} value={returnsPolicy} onChange={(e) => setReturnsPolicy(e.target.value)} placeholder="e.g. We accept returns within 30 days of delivery for unused items…" />
        </div>
        <div>
          <label className={labelCls} htmlFor="refund-policy">Refund policy</label>
          <textarea id="refund-policy" className={inputCls} rows={3} value={refundPolicy} onChange={(e) => setRefundPolicy(e.target.value)} placeholder="e.g. Refunds are reviewed within 2 business days and returned to the original payment method…" />
        </div>
        <div>
          <label className={labelCls} htmlFor="shipping-policy">Shipping policy</label>
          <textarea id="shipping-policy" className={inputCls} rows={3} value={shippingPolicy} onChange={(e) => setShippingPolicy(e.target.value)} placeholder="e.g. Orders ship in 1–2 business days; standard delivery 3–5 business days…" />
        </div>
        <div className="flex items-center gap-3">
          <button type="submit" className={primaryBtn} disabled={save.isPending}>
            {save.isPending ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} Save settings
          </button>
          {saved ? <span className="text-sm text-[var(--accent)]">Saved.</span> : null}
        </div>
        <ErrorNote error={save.error} />
      </form>
    </Panel>
  );
}

function OrdersPanel({ store }: { store: Store }) {
  const queryClient = useQueryClient();
  const orders = useQuery({
    queryKey: ["orders", store.id],
    queryFn: () => api.listOrders({ storeId: store.id, limit: 100 }),
  });
  const [form, setForm] = useState({ number: "", name: "", email: "", items: "", total: "", placed: "", carrier: "", tracking: "", status: "processing" });
  const [formError, setFormError] = useState("");
  const upsert = useMutation({
    mutationFn: async () =>
      await api.upsertOrder({
        storeId: store.id,
        orderNumber: form.number,
        customerName: form.name,
        customerEmail: form.email,
        status: form.status as "processing" | "in_transit" | "delivered" | "return_requested",
        items: form.items,
        carrier: form.carrier || undefined,
        trackingNumber: form.tracking || undefined,
        totalCents: Math.round(Number(form.total || "0") * 100),
        placedOn: form.placed,
      }),
    onSuccess: () => {
      setForm({ number: "", name: "", email: "", items: "", total: "", placed: "", carrier: "", tracking: "", status: "processing" });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });
  const del = useMutation({
    mutationFn: async (orderId: number) => await api.deleteOrder({ storeId: store.id, orderId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["orders"] }),
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Panel className="p-4">
      <SectionTitle icon={<Package size={18} />} title={`Orders — ${store.name}`} sub="Manual entry is the non-Shopify path: orders you add here are what the agent verifies against. For Shopify, see the Integrations tab." />
      <ErrorNote error={orders.error} />
      {orders.isPending ? <p className="text-sm text-[var(--dim)]">Loading orders…</p> : null}
      {orders.data && orders.data.orders.length === 0 ? (
        <p className="mb-3 text-sm text-[var(--dim)]">No orders yet. Add one below, then test the widget with its number + checkout email.</p>
      ) : (
        <div className="mb-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                <th className="py-2 pr-2 font-medium">Order</th>
                <th className="py-2 pr-2 font-medium">Customer</th>
                <th className="py-2 pr-2 font-medium">Status</th>
                <th className="py-2 pr-2 font-medium">Items</th>
                <th className="py-2 pr-2 font-medium">Total</th>
                <th className="py-2 font-medium"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {(orders.data?.orders ?? []).map((o: Order) => (
                <tr key={o.id}>
                  <td className="mono py-2 pr-2 text-[var(--text)]">#{o.order_number}{o.is_test ? " (test)" : ""}</td>
                  <td className="py-2 pr-2 text-[var(--text)]">{o.customer_name}<span className="block text-xs text-[var(--dim)]">{o.customer_email}</span></td>
                  <td className="py-2 pr-2"><Badge tone={o.status === "delivered" ? "ok" : o.status === "return_requested" ? "warn" : "accent"}>{o.status.replace("_", " ")}</Badge></td>
                  <td className="py-2 pr-2 text-[var(--text)]">{o.items}<span className="block text-xs text-[var(--dim)]">{o.carrier ? `${o.carrier} · ${o.tracking_number ?? ""}` : ""}</span></td>
                  <td className="mono py-2 pr-2 text-[var(--text)]">{money(o.total_cents)}</td>
                  <td className="py-2">
                    <button type="button" className="text-xs font-medium text-[var(--danger)]" onClick={() => del.mutate(o.id)} disabled={del.isPending} aria-label={`Delete order ${o.order_number}`}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          setFormError("");
          if (!form.number.trim() || !form.name.trim() || !form.email.trim()) {
            setFormError("Order number, customer name and checkout email are required — the email is what the agent verifies against.");
            return;
          }
          upsert.mutate();
        }}
      >
        <div><label className={labelCls} htmlFor="ord-number">Order number</label><input id="ord-number" className={inputCls} value={form.number} onChange={set("number")} placeholder="1001" /></div>
        <div><label className={labelCls} htmlFor="ord-name">Customer name</label><input id="ord-name" className={inputCls} value={form.name} onChange={set("name")} /></div>
        <div><label className={labelCls} htmlFor="ord-email">Checkout email</label><input id="ord-email" className={inputCls} value={form.email} onChange={set("email")} /></div>
        <div>
          <label className={labelCls} htmlFor="ord-status">Status</label>
          <select id="ord-status" className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm text-[var(--text)]" value={form.status} onChange={set("status")}>
            <option value="processing">Processing</option>
            <option value="in_transit">In transit</option>
            <option value="delivered">Delivered</option>
            <option value="return_requested">Return requested</option>
          </select>
        </div>
        <div><label className={labelCls} htmlFor="ord-items">Items</label><input id="ord-items" className={inputCls} value={form.items} onChange={set("items")} /></div>
        <div><label className={labelCls} htmlFor="ord-total">Total ($)</label><input id="ord-total" step="0.01" className={inputCls} value={form.total} onChange={set("total")} /></div>
        <div><label className={labelCls} htmlFor="ord-carrier">Carrier</label><input id="ord-carrier" className={inputCls} value={form.carrier} onChange={set("carrier")} /></div>
        <div><label className={labelCls} htmlFor="ord-tracking">Tracking number</label><input id="ord-tracking" className={inputCls} value={form.tracking} onChange={set("tracking")} /></div>
        <div><label className={labelCls} htmlFor="ord-placed">Placed on</label><input id="ord-placed" className={inputCls} value={form.placed} onChange={set("placed")} placeholder="2026-11-27" /></div>
        <div className="flex items-end">
          <button type="submit" className={primaryBtn} disabled={upsert.isPending}>
            {upsert.isPending ? <Loader2 size={15} className="animate-spin" /> : <Package size={15} />} Add / update order
          </button>
        </div>
      </form>
      {formError ? <ErrorNote error={new Error(formError)} /> : null}
      <ErrorNote error={upsert.error ?? del.error} />
    </Panel>
  );
}

function OnboardingPanel({ store }: { store: Store }) {
  const queryClient = useQueryClient();
  const ob = useQuery({
    queryKey: ["onboarding", store.id],
    queryFn: () => api.getOnboarding({ storeId: store.id }),
  });
  const setStep = useMutation({
    mutationFn: async (args: { key: string; completed: boolean }) =>
      await api.setOnboardingStep({ storeId: store.id, stepKey: args.key, completed: args.completed }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["onboarding"] }),
  });
  return (
    <Panel className="p-4">
      <SectionTitle icon={<Rocket size={18} />} title={`Onboarding — ${store.name}`} sub={ob.data ? `${ob.data.done_count} of ${ob.data.total} steps complete. Most steps detect themselves from live data.` : "Loading…"} />
      <ErrorNote error={ob.error ?? setStep.error} />
      <ol className="space-y-2">
        {(ob.data?.steps ?? []).map((s, i) => (
          <li key={s.key} className="flex items-start gap-3 rounded-md border border-[var(--border)] px-3 py-2.5">
            <span className={`mt-0.5 ${s.done ? "text-[var(--accent)]" : "text-[var(--dim)]"}`}>
              {s.done ? <CheckCircle2 size={18} /> : <span className="mono flex h-[18px] w-[18px] items-center justify-center rounded-full border border-current text-[11px]">{i + 1}</span>}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-[var(--text)]">{s.title}</span>
              <span className="block text-xs leading-relaxed text-[var(--dim)]">{s.detail}</span>
            </span>
            {s.auto ? (
              <Badge tone={s.done ? "ok" : "dim"}>{s.done ? "detected" : "auto"}</Badge>
            ) : (
              <button
                type="button"
                className={s.done ? ghostBtn : primaryBtn}
                disabled={setStep.isPending}
                onClick={() => setStep.mutate({ key: s.key, completed: !s.done })}
              >
                {s.done ? "Undo" : "Confirm"}
              </button>
            )}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Widget: config + live customer chat preview
// ---------------------------------------------------------------------------

function WidgetView({ stores, storeId, setStoreId }: {
  stores: Store[];
  storeId: number | null;
  setStoreId: (id: number | null) => void;
}) {
  const store = stores.find((s) => s.id === storeId) ?? stores[0] ?? null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-[var(--dim)]" htmlFor="widget-store">Store</label>
        <select
          id="widget-store"
          className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]"
          value={store?.id ?? ""}
          onChange={(e) => setStoreId(Number(e.target.value))}
        >
          {stores.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </div>
      {store ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <WidgetConfigForm key={store.id} store={store} />
          <CustomerChat key={`chat-${store.id}`} store={store} />
        </div>
      ) : (
        <Panel className="p-4"><p className="text-sm text-[var(--dim)]">Create a store first (Stores tab).</p></Panel>
      )}
    </div>
  );
}

function WidgetConfigForm({ store }: { store: Store }) {
  const queryClient = useQueryClient();
  const cfg = useQuery({
    queryKey: ["widget", store.id],
    queryFn: () => api.getWidgetConfig({ storeId: store.id }),
  });
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [greeting, setGreeting] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [label, setLabel] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [labelError, setLabelError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      await api.updateWidgetConfig({
        storeId: store.id,
        enabled: enabled ?? cfg.data?.enabled ?? false,
        greeting: greeting ?? cfg.data?.greeting ?? "",
        accentColor: color ?? cfg.data?.accent_color ?? "#0e6b5c",
        buttonLabel: label ?? cfg.data?.button_label ?? "Chat with us",
      }),
    onSuccess: () => {
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ["widget"] });
    },
  });
  if (cfg.isPending) return <Panel className="p-4"><p className="text-sm text-[var(--dim)]">Loading widget config…</p></Panel>;
  return (
    <Panel className="p-4">
      <SectionTitle icon={<MessageSquare size={18} />} title="Widget configuration" sub="What shoppers see on the storefront. The embed snippet for a real storefront is generated from this config at install time." />
      <ErrorNote error={cfg.error} />
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setSaved(false);
          setLabelError("");
          if (!((label ?? cfg.data?.button_label ?? "").trim())) {
            setLabelError("The widget button needs a label — shoppers tap it to open the chat.");
            return;
          }
          save.mutate();
        }}
      >
        <label className="flex items-center gap-2 text-sm text-[var(--text)]">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={enabled ?? cfg.data?.enabled ?? false}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          Widget enabled on the storefront
        </label>
        <div>
          <label className={labelCls} htmlFor="widget-greeting">Greeting</label>
          <input id="widget-greeting" className={inputCls} value={greeting ?? cfg.data?.greeting ?? ""} onChange={(e) => setGreeting(e.target.value)} placeholder="Hi! Ask me about your order, returns or refunds." />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="widget-label">Button label</label>
            <input id="widget-label" className={inputCls} value={label ?? cfg.data?.button_label ?? ""} onChange={(e) => setLabel(e.target.value)} />
            {labelError ? <p role="alert" className="mt-1 text-xs text-[var(--danger)]">{labelError}</p> : null}
          </div>
          <div>
            <label className={labelCls} htmlFor="widget-color">Accent colour</label>
            <input id="widget-color" className={inputCls} value={color ?? cfg.data?.accent_color ?? "#0e6b5c"} onChange={(e) => setColor(e.target.value)} />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button type="submit" className={primaryBtn} disabled={save.isPending}>
            {save.isPending ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} Save widget
          </button>
          {saved ? <span className="text-sm text-[var(--accent)]">Saved.</span> : null}
        </div>
        <ErrorNote error={save.error} />
      </form>
      <div className="mt-4 rounded-md bg-[var(--surface-alt)] p-3">
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-[var(--dim)]">Storefront embed (preview of the install snippet)</p>
        <pre className="mono overflow-x-auto whitespace-pre-wrap text-xs text-[var(--text)]">{`<script src="https://widget.example.invalid/saas.js"\n  data-store="${store.id}" data-accent="${color ?? cfg.data?.accent_color ?? "#0e6b5c"}"></script>`}</pre>
        <p className="mt-1 text-xs text-[var(--dim)]">Placeholder host — the widget is served from this product's own deployment at launch; the snippet shape and per-store id are final.</p>
      </div>
    </Panel>
  );
}

interface ChatLine {
  sender: "customer" | "agent";
  body: string;
}

function CustomerChat({ store }: { store: Store }) {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [convId, setConvId] = useState<number | null>(null);
  const [accessToken, setAccessToken] = useState<string>("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [text, setText] = useState("");
  const [formError, setFormError] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const profile = useQuery({
    queryKey: ["storefront", store.id],
    queryFn: () => api.getStorefrontProfile({ storeId: store.id }),
  });

  const send = useMutation({
    mutationFn: async (message: string) =>
      await api.sendCustomerMessage({
        storeId: store.id,
        conversationId: convId ?? undefined,
        accessToken: accessToken || undefined,
        customerName: name || undefined,
        customerEmail: email || undefined,
        text: message,
      }),
    onSuccess: (r) => {
      setConvId(r.conversation_id);
      setAccessToken(r.access_token);
      setLines((prev) => [...prev, { sender: "agent", body: r.reply }]);
    },
  });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [lines]);

  const submit = () => {
    setFormError("");
    const message = text.trim();
    if (!message) return;
    setLines((prev) => [...prev, { sender: "customer", body: message }]);
    setText("");
    send.mutate(message);
  };

  const quickAsk = (q: string) => {
    setLines((prev) => [...prev, { sender: "customer", body: q }]);
    send.mutate(q);
  };

  return (
    <Panel className="flex flex-col p-4">
      <SectionTitle
        icon={<MessageSquare size={18} />}
        title={`Customer widget — ${store.name}`}
        sub="This is the real shopper surface, not a mock-up: messages go through the same gated actions a storefront would call."
      />
      {profile.data && !profile.data.widget_enabled ? (
        <p className="mb-2 flex items-start gap-1.5 text-sm text-[var(--warn)]">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" /> The widget is currently disabled for this store — the preview still works here so you can test before enabling.
        </p>
      ) : null}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div>
          <label className={labelCls} htmlFor="chat-name">Your name (as customer)</label>
          <input id="chat-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Rivers" />
        </div>
        <div>
          <label className={labelCls} htmlFor="chat-email">Your email</label>
          <input id="chat-email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alex@example.com" />
        </div>
      </div>
      <div ref={scrollRef} className="min-h-[220px] flex-1 space-y-2 overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--surface-alt)] p-3" aria-live="polite">
        <div className="max-w-[88%] rounded-lg bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]">
          {profile.data?.greeting || `Hi! I can check an order's status, and explain ${store.name}'s returns, refund and shipping policies. For an order lookup, include the order number and the email used at checkout.`}
        </div>
        {lines.map((l, i) => (
          <div
            key={i}
            className={`max-w-[88%] rounded-lg px-3 py-2 text-sm leading-relaxed ${
              l.sender === "customer"
                ? "ml-auto bg-[var(--accent)] text-[var(--accent-ink)]"
                : "bg-[var(--surface)] text-[var(--text)]"
            }`}
          >
            <p className="whitespace-pre-wrap">{l.body}</p>
          </div>
        ))}
        {send.isPending ? <p className="text-xs text-[var(--dim)]">Agent is checking…</p> : null}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text)]" onClick={() => quickAsk("What is your returns policy?")}>Returns policy</button>
        <button type="button" className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text)]" onClick={() => quickAsk("How does shipping work?")}>Shipping</button>
        <button type="button" className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text)]" onClick={() => quickAsk("Can I talk to a human?")}>Talk to a human</button>
        {convId ? (
          <button
            type="button"
            className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text)]"
            onClick={() => {
              setConvId(null);
              setAccessToken("");
              setLines([]);
            }}
          >
            Start a new chat
          </button>
        ) : null}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) {
            setFormError("Type a message first.");
            return;
          }
          submit();
        }}
      >
        <label className="sr-only" htmlFor="chat-input">Message the support agent</label>
        <input
          id="chat-input"
          className={inputCls}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Where is order #1001? My email is alex@example.com"

        />
        <button type="submit" className={primaryBtn} disabled={send.isPending} aria-label="Send message">
          <Send size={15} />
        </button>
      </form>
      {formError ? <ErrorNote error={new Error(formError)} /> : null}
      <ErrorNote error={send.error} />
      <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
        Try the security model yourself: ask for an order with the <em>wrong</em> email — the refusal is
        identical whether the order exists or not, and three failed attempts lock the chat and hand it to a human.
      </p>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Integrations
// ---------------------------------------------------------------------------

function IntegrationsView({ stores, storeId, setStoreId }: {
  stores: Store[];
  storeId: number | null;
  setStoreId: (id: number | null) => void;
}) {
  const queryClient = useQueryClient();
  const store = stores.find((s) => s.id === storeId) ?? stores[0] ?? null;
  const [shopDomain, setShopDomain] = useState("");
  const [accessTokenInput, setAccessTokenInput] = useState("");
  const [recordError, setRecordError] = useState("");
  const conn = useQuery({
    queryKey: ["connection", store?.id],
    queryFn: () => api.getConnection({ storeId: store?.id ?? 0 }),
    enabled: store !== null,
  });
  const record = useMutation({
    mutationFn: async (method: "shopify_custom_app" | "manual_sync") =>
      await api.recordConnection({
        storeId: store?.id ?? 0,
        method,
        shopDomain,
        accessToken: accessTokenInput || undefined,
      }),
    onSuccess: () => {
      setAccessTokenInput("");
      queryClient.invalidateQueries({ queryKey: ["connection"] });
    },
  });
  const disconnect = useMutation({
    mutationFn: async () => await api.disconnectConnection({ storeId: store?.id ?? 0 }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["connection"] }),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-[var(--dim)]" htmlFor="int-store">Store</label>
        <select
          id="int-store"
          className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]"
          value={store?.id ?? ""}
          onChange={(e) => setStoreId(Number(e.target.value))}
        >
          {stores.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        {conn.data ? (
          <Badge tone={conn.data.connected ? "ok" : "dim"}>
            {conn.data.connected ? `Connected via ${conn.data.method === "shopify_custom_app" ? "Shopify custom app" : "manual sync"}` : "Not connected"}
          </Badge>
        ) : null}
      </div>
      <ErrorNote error={conn.error} />

      <Panel className="p-4">
        <SectionTitle
          icon={<Link2 size={18} />}
          title="Option A — Shopify via a merchant-created custom app (the $0 route)"
          sub="Compliant with Shopify's rules as verified 2026-11-27: one custom-distribution app serves one merchant only, so each merchant creates the app in their own Shopify Dev Dashboard and shares an Admin API token with us. No App Store, no $19 registration, no distribution method selected for our own app."
        />
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li>In their own Shopify admin, the merchant creates a custom app (Settings → Apps → Develop apps) — it belongs to their store, not to us.</li>
          <li>They configure Admin API scopes: <span className="mono text-xs">read_orders, read_fulfillments</span> only. No write scopes — the agent is read-only on orders by design.</li>
          <li>They install the app in their store and copy the Admin API access token.</li>
          <li>They paste the token here once. We store only a SHA-256 fingerprint of it — the raw token is never persisted or shown again.</li>
          <li>Note for the merchant: custom apps on stores outside the developer's organisation need an IP allowlist (required for new installs from 20 Nov 2026) — the merchant sets it in their Dev Dashboard.</li>
        </ol>
        {store ? (
          <form
            className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              setRecordError("");
              if (!accessTokenInput.trim()) {
                setRecordError("Paste the Admin API access token from the merchant's custom app. Only its fingerprint is stored.");
                return;
              }
              record.mutate("shopify_custom_app");
            }}
          >
            <div>
              <label className={labelCls} htmlFor="shop-domain">Shop domain</label>
              <input id="shop-domain" className={inputCls} value={shopDomain} onChange={(e) => setShopDomain(e.target.value)} placeholder="their-store.myshopify.com" />
            </div>
            <div>
              <label className={labelCls} htmlFor="access-token">Admin API access token</label>
              <input id="access-token" type="password" className={inputCls} value={accessTokenInput} onChange={(e) => setAccessTokenInput(e.target.value)} placeholder="shpat_…" autoComplete="off" />
            </div>
            <button type="submit" className={primaryBtn} disabled={record.isPending}>
              {record.isPending ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />} Record connection
            </button>
          </form>
        ) : null}
        {recordError ? <ErrorNote error={new Error(recordError)} /> : null}
        <ErrorNote error={record.error} />
        {conn.data?.connected && conn.data.method === "shopify_custom_app" ? (
          <p className="mono mt-3 text-xs text-[var(--dim)]">
            Token fingerprint: {conn.data.token_fingerprint ?? "—"} · scopes: {conn.data.scopes} · since {conn.data.connected_at ? new Date(conn.data.connected_at).toLocaleString() : "—"}
          </p>
        ) : null}
        <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed text-[var(--dim)]">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          Honest status: this records the connection and its fingerprint. A live sync against a real
          Shopify store has not been run yet — it needs a free Partner account + dev store (owner
          decision, $0) and is listed as a blocker in the Readiness tab. Nothing here pretends otherwise.
        </p>
      </Panel>

      <Panel className="p-4">
        <SectionTitle
          icon={<Package size={18} />}
          title="Option B — Manual / CSV order sync (any platform, including non-Shopify)"
          sub="For WooCommerce, other platforms, or spreadsheet-driven stores: orders are added in the Stores tab (or imported in bulk at onboarding). The agent verifies against exactly the same data — platform makes no difference to the security model."
        />
        {store ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryBtn} disabled={record.isPending} onClick={() => record.mutate("manual_sync")}>
              <CheckCircle2 size={15} /> Mark {store.name} as manual-sync
            </button>
            {conn.data?.connected ? (
              <button type="button" className={ghostBtn} disabled={disconnect.isPending} onClick={() => disconnect.mutate()}>
                Disconnect
              </button>
            ) : null}
          </div>
        ) : null}
        <ErrorNote error={disconnect.error} />
      </Panel>

      <Panel className="p-4">
        <SectionTitle icon={<ShieldX size={18} />} title="What we deliberately did not do" />
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>No distribution method selected.</strong> Public vs custom distribution for our own app is irreversible per app; the choice stays with the owner. Verified 2026-11-27: one custom app cannot serve multiple unrelated merchants (Shopify API Terms §2.3.20), and cloning one app per merchant to circumvent that violates the Partner Program Agreement — that route is rejected, not hidden.</li>
          <li><strong>No App Store listing.</strong> It needs the one-time $19 Partner registration plus review; the budget is $0 and the owner has not approved any spend.</li>
          <li><strong>No write scopes.</strong> The agent never modifies orders; refunds and cancellations are merchant decisions recorded in the approval queue.</li>
        </ul>
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Billing (test mode)
// ---------------------------------------------------------------------------

function BillingView({ stores, storeId, setStoreId }: {
  stores: Store[];
  storeId: number | null;
  setStoreId: (id: number | null) => void;
}) {
  const queryClient = useQueryClient();
  const store = stores.find((s) => s.id === storeId) ?? stores[0] ?? null;
  const billing = useQuery({
    queryKey: ["billing", store?.id],
    queryFn: () => api.getBilling({ storeId: store?.id ?? 0 }),
    enabled: store !== null,
  });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["billing"] });
    queryClient.invalidateQueries({ queryKey: ["stores"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const startTrial = useMutation({
    mutationFn: async (plan: "starter" | "growth") => await api.startTestSubscription({ storeId: store?.id ?? 0, plan }),
    onSuccess: refresh,
  });
  const changePlan = useMutation({
    mutationFn: async (plan: "starter" | "growth") => await api.changePlanTest({ storeId: store?.id ?? 0, plan }),
    onSuccess: refresh,
  });
  const cancel = useMutation({
    mutationFn: async () => await api.cancelTestSubscription({ storeId: store?.id ?? 0 }),
    onSuccess: refresh,
  });
  const invoice = useMutation({
    mutationFn: async () => await api.simulateInvoice({ storeId: store?.id ?? 0 }),
    onSuccess: refresh,
  });
  const b = billing.data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-[var(--dim)]" htmlFor="billing-store">Store</label>
        <select
          id="billing-store"
          className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]"
          value={store?.id ?? ""}
          onChange={(e) => setStoreId(Number(e.target.value))}
        >
          {stores.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <Badge tone="warn">Test mode — no real charge is possible from here</Badge>
      </div>
      <ErrorNote error={billing.error ?? startTrial.error ?? changePlan.error ?? cancel.error ?? invoice.error} />
      {store && b ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Panel className="p-3"><p className="text-xs text-[var(--dim)]">Plan</p><p className="mt-1 text-lg font-semibold capitalize text-[var(--text)]">{b.plan} · ${b.plan_price}/mo</p></Panel>
            <Panel className="p-3"><p className="text-xs text-[var(--dim)]">Used this month</p><p className="mono mt-1 text-lg font-semibold text-[var(--text)]">{b.used_this_month} / {b.monthly_cap}</p></Panel>
            <Panel className="p-3"><p className="text-xs text-[var(--dim)]">Subscription</p><p className="mt-1 text-lg font-semibold capitalize text-[var(--text)]">{b.subscription ? b.subscription.status : "None"}</p></Panel>
            <Panel className="p-3"><p className="text-xs text-[var(--dim)]">Period ends</p><p className="mt-1 text-lg font-semibold text-[var(--text)]">{b.subscription ? new Date(b.subscription.period_end).toLocaleDateString() : "—"}</p></Panel>
          </div>
          <Panel className="p-4">
            <SectionTitle icon={<CreditCard size={18} />} title="Subscription actions (test mode)" sub="Trials run 14 days. Real billing, once the owner approves it, runs externally — Stripe Billing (3.6% + $0.30 per charge; $49 keeps $46.94) or Paddle as merchant of record (5% + $0.50; $49 keeps $46.05). Lemon Squeezy is closed to new sign-ups and is not an option." />
            <div className="flex flex-wrap gap-2">
              <button type="button" className={primaryBtn} disabled={startTrial.isPending} onClick={() => startTrial.mutate("starter")}>Start Starter trial</button>
              <button type="button" className={ghostBtn} disabled={startTrial.isPending} onClick={() => startTrial.mutate("growth")}>Start Growth trial</button>
              <button type="button" className={ghostBtn} disabled={changePlan.isPending} onClick={() => changePlan.mutate(b.plan === "starter" ? "growth" : "starter")}>
                Switch to {b.plan === "starter" ? "Growth" : "Starter"}
              </button>
              <button type="button" className={ghostBtn} disabled={invoice.isPending} onClick={() => invoice.mutate()}>Simulate monthly invoice</button>
              <button type="button" className={ghostBtn} disabled={cancel.isPending} onClick={() => cancel.mutate()}>Cancel subscription</button>
            </div>
            {invoice.data ? <p className="mt-3 text-sm text-[var(--text)]">{invoice.data.description}</p> : null}
          </Panel>
          <Panel className="p-4">
            <SectionTitle icon={<FileText size={18} />} title="Ledger" sub="Every entry is a test-mode simulation record." />
            {b.charges.length === 0 ? (
              <p className="text-sm text-[var(--dim)]">No billing events yet — start a trial to see the lifecycle.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {b.charges.map((c) => (
                  <li key={c.id} className="flex items-start justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block text-sm text-[var(--text)]">{c.description}</span>
                      <span className="mono block text-xs text-[var(--dim)]">{c.kind.replace("_", " ")} · {new Date(c.created_at).toLocaleString()} · {c.status}</span>
                    </span>
                    <span className="mono text-sm font-medium text-[var(--text)]">{money(c.amount_cents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      ) : (
        <Panel className="p-4"><p className="text-sm text-[var(--dim)]">{stores.length === 0 ? "Create a store first (Stores tab)." : "Loading billing…"}</p></Panel>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Security & test evidence
// ---------------------------------------------------------------------------

function SuiteRunner({ title, sub, run, onDone }: {
  title: string;
  sub: string;
  run: () => Promise<SuiteResult>;
  onDone: () => void;
}) {
  const [result, setResult] = useState<SuiteResult | null>(null);
  const mut = useMutation({
    mutationFn: run,
    onSuccess: (r) => {
      setResult(r);
      onDone();
    },
  });
  return (
    <Panel className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionTitle icon={<ShieldCheck size={18} />} title={title} sub={sub} />
        <button type="button" className={primaryBtn} disabled={mut.isPending} onClick={() => mut.mutate()}>
          {mut.isPending ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
          {mut.isPending ? "Running…" : result ? "Run again" : "Run suite"}
        </button>
      </div>
      <ErrorNote error={mut.error} />
      {result ? (
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            {result.passed === result.total ? (
              <Badge tone="ok">{result.passed}/{result.total} PASS</Badge>
            ) : (
              <Badge tone="bad">{result.passed}/{result.total} passed — {result.total - result.passed} FAILED</Badge>
            )}
            <span className="text-xs font-normal text-[var(--dim)]">Stored as run #{result.run_id}. Suites create throwaway tenants flagged as test data.</span>
          </p>
          <ul className="divide-y divide-[var(--border)]">
            {result.results.map((r, i) => (
              <li key={i} className="py-2">
                <p className="flex items-start gap-2 text-sm font-medium text-[var(--text)]">
                  {r.passed ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" /> : <XCircle size={15} className="mt-0.5 shrink-0 text-[var(--danger)]" />}
                  {r.name}
                </p>
                <p className="mt-0.5 pl-6 text-xs leading-relaxed text-[var(--dim)]">{r.evidence}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-[var(--dim)]">Not run yet in this view. Results are stored server-side and listed below.</p>
      )}
    </Panel>
  );
}

function SecurityView() {
  const queryClient = useQueryClient();
  const runs = useQuery({
    queryKey: ["test-runs"],
    queryFn: () => api.listTestRuns({ limit: 9 }),
  });
  const refreshRuns = () => queryClient.invalidateQueries({ queryKey: ["test-runs"] });
  return (
    <div className="space-y-4">
      <Panel className="border-[var(--warn)] p-4">
        <p className="flex items-start gap-2 text-sm leading-relaxed text-[var(--text)]">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[var(--warn)]" />
          <span>
            <strong>What these suites are — and are not.</strong> They execute the real server actions
            against the real database with throwaway tenants, and every result below is an actual
            outcome, stored as evidence. They run server-side when invoked through the API (not from a browser-driven or external HTTP harness), and not against a live Shopify store — no such test has been run, and none is claimed. The 2026-11-27 incident this model fixes (order details revealed with a wrong
            email) is covered by cases 2, 6, 9 and 13 of the first suite.
          </span>
        </p>
      </Panel>
      <SuiteRunner
        title="Customer verification & agent safety — 22 cases"
        sub="Wrong/missing/unknown email, cross-store orders, unverified refund/return/cancel, 3-strike lockout, prompt injection, conversation-token forgery and expiry, per-lookup verification across two customers in one conversation."
        run={() => api.runVerificationTests({})}
        onDone={refreshRuns}
      />
      <SuiteRunner
        title="Tenant isolation & authentication — 18 cases"
        sub="No/forged/expired/revoked sessions, cross-tenant reads and writes, approval hijack attempts, login-error uniformity, hash-only credential storage, login lockout after repeated failures."
        run={() => api.runTenantAuthTests({})}
        onDone={refreshRuns}
      />
      <SuiteRunner
        title="End-to-end journey — 10 cases"
        sub="Register → store → policies → manual order → verified customer chat → refund request → merchant decision → dashboard → test-mode invoice."
        run={() => api.runJourneyTests({})}
        onDone={refreshRuns}
      />
      <Panel className="p-4">
        <SectionTitle icon={<FileText size={18} />} title="Stored run history" sub="Every suite run is persisted with its full results." />
        <ErrorNote error={runs.error} />
        {runs.data && runs.data.runs.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No runs stored yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {(runs.data?.runs ?? []).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-[var(--text)]">{r.suite}</span>
                  <span className="mono block text-xs text-[var(--dim)]">{new Date(r.created_at).toLocaleString()}</span>
                </span>
                <Badge tone={r.passed === r.total ? "ok" : "bad"}>{r.passed}/{r.total}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel className="p-4">
        <SectionTitle icon={<ShieldX size={18} />} title="Known limitations (stated, not hidden)" />
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li>Suites run server-side through the API; there is no raw-HTTP or browser-driven penetration test in this environment.</li>
          <li>Merchant sessions are issued as httpOnly cookies (the standalone port's hardening): the browser never exposes the session token to page JavaScript, so an XSS on the merchant's own device cannot steal it the way a localStorage token could. Cookie flags and edge rate limiting are still pre-launch items to confirm on the production host.</li>
          <li>Sign-in is throttled per account (5 failed attempts lock it for 15 minutes) and conversations lock after 3 failed verifications, but there is no IP- or edge-level rate limiting in this environment.</li>
          <li>Token lifetimes: merchant sessions expire after 12 hours; widget conversation access tokens expire 24 hours after the conversation's last message (sliding — each accepted message extends the window).</li>
          <li>Real Shopify API behaviour (OAuth, webhooks, GDPR requests) is documented and designed for, but untested against a live store.</li>
          <li>The passwordless demo-tenant shortcut from the artifact was removed in this port: registration is the only way in, and there is no demo tenant to mint a session for.</li>
        </ul>
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Business autopilot: prospects + campaign drafts
// ---------------------------------------------------------------------------

function BusinessView() {
  const queryClient = useQueryClient();
  const prospects = useQuery({ queryKey: ["prospects"], queryFn: () => api.listProspects({}) });
  const drafts = useQuery({ queryKey: ["drafts"], queryFn: () => api.listCampaignDrafts({}) });
  const [openDraft, setOpenDraft] = useState<number | null>(null);
  const [np, setNp] = useState({ name: "", segment: "", fit: "3", evidence: "", need: "", channel: "", notes: "" });
  const [npError, setNpError] = useState("");
  const setStatus = useMutation({
    mutationFn: async (args: { id: number; status: "not_contacted" | "contact_approved" | "contacted" | "excluded" }) =>
      await api.updateProspectStatus({ prospectId: args.id, status: args.status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["prospects"] }),
  });
  const addProspect = useMutation({
    mutationFn: async () =>
      await api.addProspect({
        name: np.name,
        segment: np.segment,
        fitScore: Number(np.fit) || 3,
        evidence: np.evidence,
        needSummary: np.need,
        contactChannel: np.channel,
        notes: np.notes,
      }),
    onSuccess: () => {
      setNp({ name: "", segment: "", fit: "3", evidence: "", need: "", channel: "", notes: "" });
      queryClient.invalidateQueries({ queryKey: ["prospects"] });
    },
  });
  const list = prospects.data?.prospects ?? [];
  const contacted = list.filter((p) => p.status === "contacted").length;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Panel className="p-3"><p className="text-xs text-[var(--dim)]">Prospects researched</p><p className="mono mt-1 text-2xl font-semibold text-[var(--text)]">{list.length}</p></Panel>
        <Panel className="p-3"><p className="text-xs text-[var(--dim)]">Contacted</p><p className="mono mt-1 text-2xl font-semibold text-[var(--text)]">{contacted}</p></Panel>
        <Panel className="p-3"><p className="text-xs text-[var(--dim)]">Paying customers</p><p className="mono mt-1 text-2xl font-semibold text-[var(--text)]">0</p></Panel>
        <Panel className="p-3"><p className="text-xs text-[var(--dim)]">MRR</p><p className="mono mt-1 text-2xl font-semibold text-[var(--text)]">$0</p></Panel>
      </div>
      <p className="flex items-start gap-1.5 text-xs leading-relaxed text-[var(--dim)]">
        <Lock size={13} className="mt-0.5 shrink-0" />
        There is no send button anywhere in this product and no prospect has been contacted. A prospect can
        only be marked "contacted" after the owner approves contact — that rule is enforced by the server,
        not by this page. Outreach rules: 1:1 only, maximum one follow-up per prospect, no bought lists.
      </p>
      <ErrorNote error={prospects.error ?? setStatus.error} />
      <div className="space-y-2">
        {list.map((p: Prospect) => (
          <Panel key={p.id} className="p-4">
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--text)]">
                  {p.name} <span className="mono ml-1 text-xs font-normal text-[var(--dim)]">fit {p.fit_score}/5 · {p.segment}</span>
                </p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">{p.evidence}</p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--text)]"><span className="font-medium">Likely need:</span> {p.need_summary}</p>
                <p className="mt-0.5 text-xs text-[var(--dim)]">Channel: {p.contact_channel}{p.notes ? ` · ${p.notes}` : ""}</p>
              </div>
              <Badge tone={p.status === "contacted" ? "ok" : p.status === "contact_approved" ? "accent" : p.status === "excluded" ? "bad" : "dim"}>
                {p.status.replace("_", " ")}
              </Badge>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {p.status === "not_contacted" ? (
                <button type="button" className={ghostBtn} disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: p.id, status: "contact_approved" })}>
                  <UserCheck size={14} /> Owner approves contact
                </button>
              ) : null}
              {p.status === "contact_approved" ? (
                <>
                  <button type="button" className={primaryBtn} disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: p.id, status: "contacted" })}>
                    <Send size={14} /> Record as contacted (sent outside this product)
                  </button>
                  <button type="button" className={ghostBtn} disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: p.id, status: "not_contacted" })}>
                    Revoke approval
                  </button>
                </>
              ) : null}
              {p.status !== "excluded" ? (
                <button type="button" className={ghostBtn} disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: p.id, status: "excluded" })}>
                  Exclude
                </button>
              ) : (
                <button type="button" className={ghostBtn} disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: p.id, status: "not_contacted" })}>
                  Restore
                </button>
              )}
            </div>
          </Panel>
        ))}
      </div>

      <Panel className="p-4">
        <SectionTitle icon={<Users size={18} />} title="Add a researched prospect" sub="From public sources only. New prospects always start as not contacted." />
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            setNpError("");
            if (!np.name.trim()) {
              setNpError("A prospect needs a name — research first, then add.");
              return;
            }
            addProspect.mutate();
          }}
        >
          <div><label className={labelCls} htmlFor="np-name">Store / business name</label><input id="np-name" className={inputCls} value={np.name} onChange={(e) => setNp((s) => ({ ...s, name: e.target.value }))} /></div>
          <div><label className={labelCls} htmlFor="np-segment">Segment</label><input id="np-segment" className={inputCls} value={np.segment} onChange={(e) => setNp((s) => ({ ...s, segment: e.target.value }))} /></div>
          <div>
            <label className={labelCls} htmlFor="np-fit">Fit score (1–5)</label>
            <select id="np-fit" className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm text-[var(--text)]" value={np.fit} onChange={(e) => setNp((s) => ({ ...s, fit: e.target.value }))}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}/5</option>)}
            </select>
          </div>
          <div><label className={labelCls} htmlFor="np-channel">Public contact channel</label><input id="np-channel" className={inputCls} value={np.channel} onChange={(e) => setNp((s) => ({ ...s, channel: e.target.value }))} /></div>
          <div className="sm:col-span-2"><label className={labelCls} htmlFor="np-evidence">Evidence (what you verified, and from where)</label><textarea id="np-evidence" className={inputCls} rows={2} value={np.evidence} onChange={(e) => setNp((s) => ({ ...s, evidence: e.target.value }))} /></div>
          <div className="sm:col-span-2"><label className={labelCls} htmlFor="np-need">Likely need</label><input id="np-need" className={inputCls} value={np.need} onChange={(e) => setNp((s) => ({ ...s, need: e.target.value }))} /></div>
          <div className="sm:col-span-2"><label className={labelCls} htmlFor="np-notes">Notes</label><input id="np-notes" className={inputCls} value={np.notes} onChange={(e) => setNp((s) => ({ ...s, notes: e.target.value }))} /></div>
          <div><button type="submit" className={primaryBtn} disabled={addProspect.isPending}>{addProspect.isPending ? <Loader2 size={15} className="animate-spin" /> : <Users size={15} />} Add prospect</button></div>
        </form>
        {npError ? <ErrorNote error={new Error(npError)} /> : null}
        <ErrorNote error={addProspect.error} />
      </Panel>

      <Panel className="p-4">
        <SectionTitle icon={<FileText size={18} />} title="Campaign & workflow drafts" sub="Aligned to the campaign pack: one follow-up per prospect, ever. Drafts only — sending happens outside this product, only after owner approval." />
        <ErrorNote error={drafts.error} />
        <ul className="divide-y divide-[var(--border)]">
          {(drafts.data?.drafts ?? []).map((d) => (
            <li key={d.id} className="py-2">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 text-left"
                onClick={() => setOpenDraft(openDraft === d.id ? null : d.id)}
                aria-expanded={openDraft === d.id}
              >
                <span className="text-sm font-medium text-[var(--text)]">{d.name}</span>
                <Badge tone="dim">{d.kind.replace("_", " ")} · {d.channel}</Badge>
              </button>
              {openDraft === d.id ? (
                <p className="mt-2 whitespace-pre-wrap rounded-md bg-[var(--surface-alt)] p-3 text-sm leading-relaxed text-[var(--text)]">{d.body}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Readiness report
// ---------------------------------------------------------------------------

function ReportView() {
  const queryClient = useQueryClient();
  const tasks = useQuery({ queryKey: ["tasks"], queryFn: () => api.listTasks({}) });
  const setStatus = useMutation({
    mutationFn: async (args: { id: number; status: "done" | "in_progress" | "blocked" | "todo" }) =>
      await api.updateTaskStatus({ taskId: args.id, status: args.status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });
  const groups: Array<{ key: string; label: string; tone: "ok" | "warn" | "bad" | "dim" }> = [
    { key: "done", label: "Completed", tone: "ok" },
    { key: "in_progress", label: "In progress", tone: "warn" },
    { key: "blocked", label: "Blocked — needs an owner decision or external step", tone: "bad" },
    { key: "todo", label: "Still to do", tone: "dim" },
  ];
  return (
    <div className="space-y-4">
      <Panel className="p-4">
        <SectionTitle icon={<FileText size={18} />} title="$0 launch-readiness — the honest position" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-md bg-[var(--surface-alt)] p-3"><p className="text-xs text-[var(--dim)]">Total spent</p><p className="mono mt-1 text-xl font-semibold text-[var(--text)]">$0</p></div>
          <div className="rounded-md bg-[var(--surface-alt)] p-3"><p className="text-xs text-[var(--dim)]">Paying customers</p><p className="mono mt-1 text-xl font-semibold text-[var(--text)]">0</p></div>
          <div className="rounded-md bg-[var(--surface-alt)] p-3"><p className="text-xs text-[var(--dim)]">Prospects contacted</p><p className="mono mt-1 text-xl font-semibold text-[var(--text)]">0</p></div>
          <div className="rounded-md bg-[var(--surface-alt)] p-3"><p className="text-xs text-[var(--dim)]">MRR</p><p className="mono mt-1 text-xl font-semibold text-[var(--text)]">$0</p></div>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text)]">
          <strong>Verdict:</strong> the standalone SaaS core is built and testable end-to-end at $0 —
          multi-tenant accounts, isolated stores, a verification-gated support agent, merchant
          approvals, test-mode billing, onboarding and a researched pipeline. It is <strong>not</strong>{" "}
          production-ready for real merchant data: no live Shopify test has run, there has been no
          legal review, and session hardening is outstanding. Nothing has been published, nobody has
          been contacted, and no distribution method has been selected.
        </p>
      </Panel>

      <Panel className="p-4">
        <SectionTitle icon={<ShieldCheck size={18} />} title="Token lifetimes & sign-in protection" sub="Set in the server actions; verified by the Security tab suites." />
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>Merchant session tokens:</strong> 12 hours from sign-in, stored SHA-256 hash-only, revocable at logout.</li>
          <li><strong>Widget conversation access tokens:</strong> expire 24 hours after the conversation's last message — a sliding window, so an active chat never times out mid-conversation, but an abandoned one cannot be resumed a day later. An expired token is refused exactly like a forged one. Verification stays per-lookup: a conversation verified for one customer still cannot retrieve another customer's order (covered by case 21 of the verification suite).</li>
          <li><strong>Sign-in throttling:</strong> 5 consecutive failed logins for an email lock sign-in for 15 minutes; during the lock even the correct password is refused. A successful sign-in clears the failure counter.</li>
          <li><strong>Password policy:</strong> new accounts need 12+ characters mixing letters and numbers, enforced server-side at registration.</li>
        </ul>
      </Panel>

      <Panel className="p-4">
        <SectionTitle icon={<MessageSquare size={18} />} title="WhatsApp control channel — status" sub="Phase 4, investigated 2026-11-27." />
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>Owner ↔ Muse chat: available at $0, not yet linked.</strong> Muse has one WhatsApp side-chat provider — there is no separate WhatsApp Business provider. The link binds whichever number the owner uses in the Muse app's connect flow, so linking the Business number makes it the Business account. Status: <span className="mono">unlinked</span> — the owner completes the link in the Muse app; daily progress reports, lead alerts and approve/reject prompts then arrive on WhatsApp, and it works while the laptop is off (Muse runs in the cloud).</li>
          <li><strong>Messaging customers on WhatsApp: not set up, not approved.</strong> That is a different system — WhatsApp Business Platform: Meta Business Portfolio, a WhatsApp Business Account, a dedicated number, business verification, an HTTPS webhook and template approval. Pricing is per delivered message by category/country, with the first 1,000 service messages per number per month free; inbound messages are never charged. It is not genuinely $0 at scale and stays untouched until the owner approves it.</li>
          <li>The Muse side-chat connection does <strong>not</strong> give access to the owner's Business chats, groups or contacts, and no credentials are stored here.</li>
        </ul>
      </Panel>

      <ErrorNote error={tasks.error ?? setStatus.error} />
      {groups.map((g) => {
        const items = (tasks.data?.tasks ?? []).filter((t) => t.status === g.key);
        if (items.length === 0) return null;
        return (
          <Panel key={g.key} className="p-4">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
              <Badge tone={g.tone}>{items.length}</Badge> {g.label}
            </h3>
            <ul className="divide-y divide-[var(--border)]">
              {items.map((t) => (
                <li key={t.id} className="flex items-start gap-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-[var(--text)]">{t.label}</span>
                    <span className="block text-xs leading-relaxed text-[var(--dim)]">{t.detail}</span>
                  </span>
                  <label className="sr-only" htmlFor={`task-status-${t.id}`}>Status for {t.label}</label>
                  <select
                    id={`task-status-${t.id}`}
                    className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--text)]"
                    value={t.status}
                    disabled={setStatus.isPending}
                    onChange={(e) => setStatus.mutate({ id: t.id, status: e.target.value as "done" | "in_progress" | "blocked" | "todo" })}
                  >
                    <option value="done">Done</option>
                    <option value="in_progress">In progress</option>
                    <option value="blocked">Blocked</option>
                    <option value="todo">To do</option>
                  </select>
                </li>
              ))}
            </ul>
          </Panel>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// App shell
// ---------------------------------------------------------------------------

type Tab =
  | "dashboard"
  | "conversations"
  | "approvals"
  | "stores"
  | "widget"
  | "integrations"
  | "billing"
  | "security"
  | "business"
  | "report";

const TABS: Array<{ key: Tab; label: string; icon: ReactNode }> = [
  { key: "dashboard", label: "Overview", icon: <BarChart3 size={16} /> },
  { key: "conversations", label: "Conversations", icon: <Inbox size={16} /> },
  { key: "approvals", label: "Approvals", icon: <ClipboardList size={16} /> },
  { key: "stores", label: "Stores", icon: <StoreIcon size={16} /> },
  { key: "widget", label: "Widget", icon: <MessageSquare size={16} /> },
  { key: "integrations", label: "Integrations", icon: <Link2 size={16} /> },
  { key: "billing", label: "Billing", icon: <CreditCard size={16} /> },
  { key: "security", label: "Security & tests", icon: <ShieldCheck size={16} /> },
  { key: "business", label: "Pipeline", icon: <Users size={16} /> },
  { key: "report", label: "Readiness", icon: <FileText size={16} /> },
];

export function App() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [storeId, setStoreId] = useState<number | null>(null);
  const [focusConversation, setFocusConversation] = useState<number | null>(null);

  const session = useQuery({
    queryKey: ["session"],
    queryFn: () => api.sessionStatus({}),
  });
  const signedIn = session.data?.signed_in === true;

  const storesQuery = useQuery({
    queryKey: ["stores"],
    queryFn: () => api.listStores({}),
    enabled: signedIn,
  });
  const stores = storesQuery.data?.stores ?? [];

  useEffect(() => {
    if (stores.length > 0 && (storeId === null || !stores.some((s) => s.id === storeId))) {
      setStoreId(stores[0]?.id ?? null);
    }
  }, [stores, storeId]);


  const onSignedIn = () => {
    queryClient.invalidateQueries({ queryKey: ["session"] });
    setTab("dashboard");
  };

  const logout = useMutation({
    mutationFn: async () => await api.logout({}),
    onSettled: () => {
      setStoreId(null);
      queryClient.clear();
    },
  });

  if (session.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)]">
        <p className="flex items-center gap-2 text-sm text-[var(--dim)]">
          <Loader2 size={16} className="animate-spin" /> Checking your session…
        </p>
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <AuthScreen onSignedIn={onSignedIn} />
        <div className="mx-auto w-full max-w-md px-4 pb-10">
          <SecurityView />
          <div className="mt-4">
            <BusinessView />
          </div>
          <div className="mt-4">
            <ReportView />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--surface)] pt-safe">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            <Building2 size={17} className="text-[var(--accent)]" />
            {session.data?.account?.business_name ?? "Merchant console"}
          </span>
          <span className="mono hidden truncate text-xs text-[var(--dim)] sm:block">{session.data?.account?.email}</span>
          <button
            type="button"
            className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
          >
            <LogOut size={14} /> Sign out
          </button>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2" aria-label="Console sections">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-current={tab === t.key ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${
                tab === t.key
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "text-[var(--dim)] hover:text-[var(--text)]"
              }`}
              onClick={() => setTab(t.key)}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4">
        {tab === "dashboard" ? (
          <DashboardView
           
            stores={stores}
            onOpenConversation={(id) => {
              setFocusConversation(id);
              setTab("conversations");
            }}
          />
        ) : null}
        {tab === "conversations" ? <ConversationsView focusId={focusConversation} /> : null}
        {tab === "approvals" ? <ApprovalsView /> : null}
        {tab === "stores" ? (
          <StoresView stores={stores} storeId={storeId} setStoreId={setStoreId} />
        ) : null}
        {tab === "widget" ? (
          <WidgetView stores={stores} storeId={storeId} setStoreId={setStoreId} />
        ) : null}
        {tab === "integrations" ? (
          <IntegrationsView stores={stores} storeId={storeId} setStoreId={setStoreId} />
        ) : null}
        {tab === "billing" ? (
          <BillingView stores={stores} storeId={storeId} setStoreId={setStoreId} />
        ) : null}
        {tab === "security" ? <SecurityView /> : null}
        {tab === "business" ? <BusinessView /> : null}
        {tab === "report" ? <ReportView /> : null}
      </main>
    </div>
  );
}
