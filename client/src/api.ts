import { z } from "zod";

// Typed fetch client for the standalone multi-tenant AI support SaaS.
//
// Contract (see CLIENT_NOTES.md): every action is a POST to `/api/<action>`
// with a JSON body of `{ args }` and `credentials: "include"` — the merchant
// session travels in an httpOnly cookie set by the server, so no session
// token is ever sent from, or stored in, this client. A non-2xx response
// throws an Error carrying the server's message.
//
// Request/response shapes mirror the zod schemas in the artifact's
// `server/src/actions.ts`, with one deliberate difference: the merchant
// `token` request field is dropped everywhere — the server reads the session
// from the cookie instead. Response shapes are unchanged, including
// `register`/`login` still returning a `token` field in their payload; this
// client ignores it and never stores it.
//
// Responses are validated against the zod schemas below. If a response does
// not match (e.g. the server added a field the client does not know about
// yet), the raw payload is returned and a warning is logged instead of
// breaking the UI — the shapes are a contract check, not a crash vector.

// ---------------------------------------------------------------------------
// Shared output shapes (mirrors server/src/actions.ts)
// ---------------------------------------------------------------------------

const accountSchema = z.object({
  id: z.number(),
  business_name: z.string(),
  email: z.string(),
});

const authResponseSchema = z.object({
  token: z.string(),
  expires_at: z.string(),
  account: accountSchema,
});

const storeSchema = z.object({
  id: z.number(),
  account_id: z.number(),
  name: z.string(),
  domain: z.string(),
  platform: z.string(),
  plan: z.string(),
  monthly_cap: z.number(),
  plan_price: z.number(),
  returns_window_days: z.number(),
  returns_policy: z.string(),
  refund_policy: z.string(),
  shipping_policy: z.string(),
  support_email: z.string(),
  is_demo: z.boolean(),
  created_at: z.string(),
});

const orderSchema = z.object({
  id: z.number(),
  store_id: z.number(),
  order_number: z.string(),
  customer_name: z.string(),
  customer_email: z.string(),
  status: z.string(),
  items: z.string(),
  carrier: z.string().nullable(),
  tracking_number: z.string().nullable(),
  total_cents: z.number(),
  placed_on: z.string(),
  is_test: z.boolean(),
});

const conversationSchema = z.object({
  id: z.number(),
  store_id: z.number(),
  store_name: z.string(),
  customer_name: z.string(),
  customer_email: z.string(),
  intent: z.string(),
  status: z.string(),
  failed_verifications: z.number(),
  is_test: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});

const messageSchema = z.object({
  id: z.number(),
  sender: z.string(),
  body: z.string(),
  created_at: z.string(),
});

const approvalSchema = z.object({
  id: z.number(),
  store_id: z.number(),
  store_name: z.string(),
  conversation_id: z.number().nullable(),
  type: z.string(),
  order_number: z.string().nullable(),
  customer_email: z.string(),
  summary: z.string(),
  status: z.string(),
  is_test: z.boolean(),
  created_at: z.string(),
  decided_at: z.string().nullable(),
});

const subscriptionSchema = z.object({
  id: z.number(),
  plan: z.string(),
  status: z.string(),
  test_mode: z.boolean(),
  period_start: z.string(),
  period_end: z.string(),
});

const chargeSchema = z.object({
  id: z.number(),
  kind: z.string(),
  description: z.string(),
  amount_cents: z.number(),
  status: z.string(),
  created_at: z.string(),
});

const testResultSchema = z.object({
  name: z.string(),
  passed: z.boolean(),
  evidence: z.string(),
});

const suiteResponseSchema = z.object({
  suite: z.string(),
  total: z.number(),
  passed: z.number(),
  run_id: z.number(),
  results: z.array(testResultSchema),
});

const okSchema = z.object({ ok: z.literal(true) });

// ---------------------------------------------------------------------------
// Per-action response schemas
// ---------------------------------------------------------------------------

const sessionStatusSchema = z.object({
  signed_in: z.boolean(),
  account: accountSchema.nullable(),
  expires_at: z.string().nullable(),
});

const storesSchema = z.object({ stores: z.array(storeSchema) });
const storeResponseSchema = z.object({ store: storeSchema });

const dashboardSchema = z.object({
  stores: z.number(),
  conversations: z.number(),
  resolved: z.number(),
  escalated: z.number(),
  pending_approvals: z.number(),
  awaiting_approval: z.number(),
  resolution_rate: z.number(),
  minutes_saved: z.number(),
  est_cost_usd: z.number(),
  usage: z.array(
    z.object({
      store_id: z.number(),
      store_name: z.string(),
      used: z.number(),
      cap: z.number(),
      pct: z.number(),
    }),
  ),
  attention: z.array(conversationSchema),
});

const ordersSchema = z.object({ orders: z.array(orderSchema) });
const orderResponseSchema = z.object({ order: orderSchema });

const conversationsSchema = z.object({ conversations: z.array(conversationSchema) });
const conversationResponseSchema = z.object({
  conversation: conversationSchema,
  messages: z.array(messageSchema),
});

const approvalsSchema = z.object({ approvals: z.array(approvalSchema) });

const storefrontProfileSchema = z.object({
  store_id: z.number(),
  name: z.string(),
  platform: z.string(),
  widget_enabled: z.boolean(),
  greeting: z.string(),
  accent_color: z.string(),
  button_label: z.string(),
});

const customerMessageSchema = z.object({
  conversation_id: z.number(),
  access_token: z.string(),
  access_token_expires_at: z.string(),
  reply: z.string(),
  status: z.string(),
  intent: z.string(),
  approval_id: z.number().nullable(),
});

const widgetConfigSchema = z.object({
  enabled: z.boolean(),
  greeting: z.string(),
  accent_color: z.string(),
  button_label: z.string(),
});

const connectionSchema = z.object({
  connected: z.boolean(),
  method: z.string().nullable(),
  shop_domain: z.string(),
  scopes: z.string(),
  token_fingerprint: z.string().nullable(),
  connected_at: z.string().nullable(),
});

const billingSchema = z.object({
  store_id: z.number(),
  plan: z.string(),
  plan_price: z.number(),
  monthly_cap: z.number(),
  used_this_month: z.number(),
  subscription: subscriptionSchema.nullable(),
  charges: z.array(chargeSchema),
});

const invoiceSchema = z.object({
  amount_cents: z.number(),
  description: z.string(),
});

const onboardingSchema = z.object({
  steps: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      detail: z.string(),
      done: z.boolean(),
      auto: z.boolean(),
    }),
  ),
  done_count: z.number(),
  total: z.number(),
});

const prospectsSchema = z.object({
  prospects: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      segment: z.string(),
      fit_score: z.number(),
      status: z.string(),
      evidence: z.string(),
      need_summary: z.string(),
      contact_channel: z.string(),
      notes: z.string(),
    }),
  ),
});

const prospectIdSchema = z.object({ id: z.number() });

const campaignDraftsSchema = z.object({
  drafts: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      kind: z.string(),
      channel: z.string(),
      body: z.string(),
    }),
  ),
});

const tasksSchema = z.object({
  tasks: z.array(
    z.object({
      id: z.number(),
      label: z.string(),
      detail: z.string(),
      status: z.string(),
    }),
  ),
});

const testRunsSchema = z.object({
  runs: z.array(
    z.object({
      id: z.number(),
      suite: z.string(),
      total: z.number(),
      passed: z.number(),
      created_at: z.string(),
    }),
  ),
});

// ---------------------------------------------------------------------------
// Exported types (inferred from the response schemas, as in the artifact
// where they were inferred from the server action types)
// ---------------------------------------------------------------------------

export type Account = z.infer<typeof accountSchema>;
export type AuthResponse = z.infer<typeof authResponseSchema>;
export type Store = z.infer<typeof storeSchema>;
export type Order = z.infer<typeof orderSchema>;
export type Conversation = z.infer<typeof conversationSchema>;
export type ConversationMessage = z.infer<typeof messageSchema>;
export type Approval = z.infer<typeof approvalSchema>;
export type Subscription = z.infer<typeof subscriptionSchema>;
export type Charge = z.infer<typeof chargeSchema>;
export type TestResult = z.infer<typeof testResultSchema>;
export type SuiteResult = z.infer<typeof suiteResponseSchema>;
export type SessionStatus = z.infer<typeof sessionStatusSchema>;
export type Dashboard = z.infer<typeof dashboardSchema>;
export type StorefrontProfile = z.infer<typeof storefrontProfileSchema>;
export type CustomerMessageResult = z.infer<typeof customerMessageSchema>;
export type WidgetConfig = z.infer<typeof widgetConfigSchema>;
export type Connection = z.infer<typeof connectionSchema>;
export type Billing = z.infer<typeof billingSchema>;
export type Onboarding = z.infer<typeof onboardingSchema>;
export type Prospect = z.infer<typeof prospectsSchema>["prospects"][number];
export type CampaignDraft = z.infer<typeof campaignDraftsSchema>["drafts"][number];
export type TaskRecord = z.infer<typeof tasksSchema>["tasks"][number];
export type TestRun = z.infer<typeof testRunsSchema>["runs"][number];

// ---------------------------------------------------------------------------
// Request types (mirrors the server request schemas, minus `token`)
// ---------------------------------------------------------------------------

export type Platform = "shopify" | "woocommerce" | "other" | "manual";
export type Plan = "starter" | "growth";
export type OrderStatus = "processing" | "in_transit" | "delivered" | "return_requested";
export type ConversationStatus = "open" | "resolved" | "escalated";
export type ApprovalDecision = "approved" | "denied";
export type ProspectStatus = "not_contacted" | "contact_approved" | "contacted" | "excluded";
export type TaskStatus = "done" | "in_progress" | "blocked" | "todo";
export type ConnectionMethod = "shopify_custom_app" | "manual_sync";

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

function serverErrorMessage(data: unknown, fallback: string): string {
  if (typeof data === "string" && data.trim()) return data;
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (typeof obj.error === "string" && obj.error.trim()) return obj.error;
    if (typeof obj.message === "string" && obj.message.trim()) return obj.message;
    if (obj.error && typeof obj.error === "object") {
      const nested = (obj.error as Record<string, unknown>).message;
      if (typeof nested === "string" && nested.trim()) return nested;
    }
  }
  return fallback;
}

async function callAction<T>(
  action: string,
  args: unknown,
  responseSchema: z.ZodType<T>,
): Promise<T> {
  const res = await fetch(`/api/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ args: args ?? {} }),
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error(serverErrorMessage(data, `Request failed (${action}): ${res.status} ${res.statusText}`));
  }
  const parsed = responseSchema.safeParse(data);
  if (!parsed.success) {
    console.warn(`[api] Response for "${action}" did not match its schema; using raw payload.`, parsed.error.flatten());
    return data as T;
  }
  return parsed.data;
}

// ---------------------------------------------------------------------------
// Actions — one typed function per published action, same names as the
// artifact. `createDemoTenant` and `seedBusinessData` are intentionally NOT
// exposed: both were removed server-side in the port.
// ---------------------------------------------------------------------------

export const api = {
  register: (args: { businessName: string; email: string; password: string }) =>
    callAction("register", args, authResponseSchema),

  login: (args: { email: string; password: string }) =>
    callAction("login", args, authResponseSchema),

  logout: (args: Record<string, never> = {}) =>
    callAction("logout", args, okSchema),

  sessionStatus: (args: Record<string, never> = {}) =>
    callAction("sessionStatus", args, sessionStatusSchema),

  listStores: (args: Record<string, never> = {}) =>
    callAction("listStores", args, storesSchema),

  createStore: (args: { name: string; domain?: string; platform?: Platform }) =>
    callAction("createStore", args, storeResponseSchema),

  updateStoreSettings: (args: {
    storeId: number;
    plan?: Plan;
    returnsWindowDays?: number;
    returnsPolicy?: string;
    refundPolicy?: string;
    shippingPolicy?: string;
    supportEmail?: string;
  }) => callAction("updateStoreSettings", args, storeResponseSchema),

  getDashboard: (args: { storeId?: number } = {}) =>
    callAction("getDashboard", args, dashboardSchema),

  listOrders: (args: { storeId: number; limit?: number }) =>
    callAction("listOrders", args, ordersSchema),

  upsertOrder: (args: {
    storeId: number;
    orderNumber: string;
    customerName: string;
    customerEmail: string;
    status?: OrderStatus;
    items?: string;
    carrier?: string;
    trackingNumber?: string;
    totalCents?: number;
    placedOn?: string;
  }) => callAction("upsertOrder", args, orderResponseSchema),

  deleteOrder: (args: { storeId: number; orderId: number }) =>
    callAction("deleteOrder", args, okSchema),

  listConversations: (args: { storeId?: number; status?: string; limit?: number } = {}) =>
    callAction("listConversations", args, conversationsSchema),

  getConversation: (args: { conversationId: number }) =>
    callAction("getConversation", args, conversationResponseSchema),

  merchantReply: (args: { conversationId: number; body: string }) =>
    callAction("merchantReply", args, okSchema),

  setConversationStatus: (args: { conversationId: number; status: ConversationStatus }) =>
    callAction("setConversationStatus", args, okSchema),

  listApprovals: (args: { storeId?: number; status?: string } = {}) =>
    callAction("listApprovals", args, approvalsSchema),

  decideApproval: (args: { approvalId: number; decision: ApprovalDecision }) =>
    callAction("decideApproval", args, okSchema),

  getStorefrontProfile: (args: { storeId: number }) =>
    callAction("getStorefrontProfile", args, storefrontProfileSchema),

  sendCustomerMessage: (args: {
    storeId: number;
    conversationId?: number;
    accessToken?: string;
    customerName?: string;
    customerEmail?: string;
    text: string;
  }) => callAction("sendCustomerMessage", args, customerMessageSchema),

  getWidgetConfig: (args: { storeId: number }) =>
    callAction("getWidgetConfig", args, widgetConfigSchema),

  updateWidgetConfig: (args: {
    storeId: number;
    enabled: boolean;
    greeting: string;
    accentColor: string;
    buttonLabel: string;
  }) => callAction("updateWidgetConfig", args, okSchema),

  getConnection: (args: { storeId: number }) =>
    callAction("getConnection", args, connectionSchema),

  recordConnection: (args: {
    storeId: number;
    method: ConnectionMethod;
    shopDomain?: string;
    scopes?: string;
    accessToken?: string;
  }) => callAction("recordConnection", args, okSchema),

  disconnectConnection: (args: { storeId: number }) =>
    callAction("disconnectConnection", args, okSchema),

  getBilling: (args: { storeId: number }) =>
    callAction("getBilling", args, billingSchema),

  startTestSubscription: (args: { storeId: number; plan: Plan }) =>
    callAction("startTestSubscription", args, okSchema),

  changePlanTest: (args: { storeId: number; plan: Plan }) =>
    callAction("changePlanTest", args, okSchema),

  cancelTestSubscription: (args: { storeId: number }) =>
    callAction("cancelTestSubscription", args, okSchema),

  simulateInvoice: (args: { storeId: number }) =>
    callAction("simulateInvoice", args, invoiceSchema),

  getOnboarding: (args: { storeId: number }) =>
    callAction("getOnboarding", args, onboardingSchema),

  setOnboardingStep: (args: { storeId: number; stepKey: string; completed: boolean }) =>
    callAction("setOnboardingStep", args, okSchema),

  listProspects: (args: Record<string, never> = {}) =>
    callAction("listProspects", args, prospectsSchema),

  updateProspectStatus: (args: { prospectId: number; status: ProspectStatus }) =>
    callAction("updateProspectStatus", args, okSchema),

  addProspect: (args: {
    name: string;
    segment?: string;
    fitScore?: number;
    evidence?: string;
    needSummary?: string;
    contactChannel?: string;
    notes?: string;
  }) => callAction("addProspect", args, prospectIdSchema),

  listCampaignDrafts: (args: Record<string, never> = {}) =>
    callAction("listCampaignDrafts", args, campaignDraftsSchema),

  listTasks: (args: Record<string, never> = {}) =>
    callAction("listTasks", args, tasksSchema),

  updateTaskStatus: (args: { taskId: number; status: TaskStatus }) =>
    callAction("updateTaskStatus", args, okSchema),

  listTestRuns: (args: { limit?: number } = {}) =>
    callAction("listTestRuns", args, testRunsSchema),

  runVerificationTests: (args: Record<string, never> = {}) =>
    callAction("runVerificationTests", args, suiteResponseSchema),

  runTenantAuthTests: (args: Record<string, never> = {}) =>
    callAction("runTenantAuthTests", args, suiteResponseSchema),

  runJourneyTests: (args: Record<string, never> = {}) =>
    callAction("runJourneyTests", args, suiteResponseSchema),
};

export type Api = typeof api;
