// Schema for the standalone multi-tenant AI support SaaS — Postgres port.
//
// Ported from the artifact's SQLite schema
// (standalone-multi-tenant-ai-support-saas/server/src/schema.ts).
// Table names, column names, and defaults are unchanged; only the
// Drizzle dialect and the underlying column types changed. See
// port/DB_NOTES.md for every type-mapping decision.
//
// Tenancy model: a merchant ACCOUNT owns one or more STORES. Every
// tenant-owned row carries store_id (and stores carry account_id), and
// every merchant action resolves the caller's session to an account and
// filters by that account's stores server-side. There is no code path
// where a client-supplied store id alone grants access.
//
// Credentials: passwords are stored as PBKDF2-HMAC-SHA256 hashes with a
// per-account random salt (never plaintext). Session tokens are 256-bit
// random values; only their SHA-256 hash is stored.
//
// NOTE: this schema intentionally has NO foreign keys — same as the
// original SQLite schema. Tenancy is enforced in the server code, not
// by the database, so the tables stay independently droppable/seedable.

import {
  boolean,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// Native Postgres enum types. In the SQLite original these were TEXT
// columns with an enum value list (a CHECK constraint); here they become
// real enum types so the database enforces the same value set. Names
// follow the drizzle-kit convention <table>_<column>.
export const storesPlatformEnum = pgEnum("stores_platform", ["shopify", "woocommerce", "other", "manual"]);
export const storesPlanEnum = pgEnum("stores_plan", ["starter", "growth"]);
export const ordersStatusEnum = pgEnum("orders_status", ["processing", "in_transit", "delivered", "return_requested"]);
export const conversationsStatusEnum = pgEnum("conversations_status", ["open", "resolved", "escalated", "awaiting_approval"]);
export const messagesSenderEnum = pgEnum("messages_sender", ["customer", "agent", "merchant", "system"]);
export const approvalsTypeEnum = pgEnum("approvals_type", ["refund_request", "return_request", "cancellation_request"]);
export const approvalsStatusEnum = pgEnum("approvals_status", ["pending", "approved", "denied"]);
export const connectionsMethodEnum = pgEnum("connections_method", ["shopify_custom_app", "manual_sync"]);
export const connectionsStatusEnum = pgEnum("connections_status", ["connected", "disconnected"]);
export const subscriptionsPlanEnum = pgEnum("subscriptions_plan", ["starter", "growth"]);
export const subscriptionsStatusEnum = pgEnum("subscriptions_status", ["trialing", "active", "cancelled"]);
export const billingChargesKindEnum = pgEnum("billing_charges_kind", ["trial_start", "plan_change", "invoice_simulation", "cancellation"]);
export const prospectsStatusEnum = pgEnum("prospects_status", ["not_contacted", "contact_approved", "contacted", "excluded"]);
export const campaignDraftsKindEnum = pgEnum("campaign_drafts_kind", ["outreach", "followup", "demo", "checkin", "exit_survey"]);
export const tasksStatusEnum = pgEnum("tasks_status", ["done", "in_progress", "blocked", "todo"]);

export const accounts = pgTable("accounts", {
  id: serial("id").primaryKey(),
  businessName: text("business_name").notNull(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  passwordSalt: text("password_salt").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

// Per-email merchant login throttle. One row per email that has failed a
// sign-in: after MAX_LOGIN_FAILURES consecutive failures the account is
// locked for a fixed window (locked_until), during which even the correct
// password is refused. A successful sign-in deletes the row.
export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull(),
    failures: integer("failures").notNull().default(0),
    lockedUntil: timestamp("locked_until", {
      withTimezone: true,
      mode: "date",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("login_attempts_email_unique").on(t.email)],
);

export const sessions = pgTable("sessions", {
  id: serial("id").primaryKey(),
  accountId: integer("account_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
  revoked: boolean("revoked").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const stores = pgTable("stores", {
  id: serial("id").primaryKey(),
  accountId: integer("account_id").notNull(),
  name: text("name").notNull(),
  domain: text("domain").notNull().default(""),
  platform: storesPlatformEnum("platform").notNull().default("manual"),
  plan: storesPlanEnum("plan").notNull().default("starter"),
  monthlyCap: integer("monthly_cap").notNull().default(300),
  planPrice: integer("plan_price").notNull().default(49),
  returnsWindowDays: integer("returns_window_days").notNull().default(30),
  returnsPolicy: text("returns_policy").notNull().default(""),
  refundPolicy: text("refund_policy").notNull().default(""),
  shippingPolicy: text("shipping_policy").notNull().default(""),
  supportEmail: text("support_email").notNull().default(""),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").notNull(),
  orderNumber: text("order_number").notNull(),
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email").notNull(),
  status: ordersStatusEnum("status").notNull().default("processing"),
  items: text("items").notNull().default(""),
  carrier: text("carrier"),
  trackingNumber: text("tracking_number"),
  totalCents: integer("total_cents").notNull().default(0),
  placedOn: text("placed_on").notNull().default(""),
  isTest: boolean("is_test").notNull().default(false),
});

export const conversations = pgTable("conversations", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").notNull(),
  customerName: text("customer_name").notNull().default(""),
  customerEmail: text("customer_email").notNull().default(""),
  intent: text("intent").notNull().default("unknown"),
  // Unguessable per-conversation token, returned only to the customer who
  // started the conversation. Continuing a conversation requires it.
  // The token expires 24 hours after the conversation's last message
  // (sliding expiry, refreshed on every accepted message); after that the
  // conversation can no longer be continued from the widget.
  accessToken: text("access_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", {
    withTimezone: true,
    mode: "date",
  }),
  status: conversationsStatusEnum("status").notNull().default("open"),
  failedVerifications: integer("failed_verifications").notNull().default(0),
  isTest: boolean("is_test").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id").notNull(),
  sender: messagesSenderEnum("sender").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const approvals = pgTable("approvals", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").notNull(),
  conversationId: integer("conversation_id"),
  type: approvalsTypeEnum("type").notNull(),
  orderNumber: text("order_number"),
  customerEmail: text("customer_email").notNull().default(""),
  summary: text("summary").notNull().default(""),
  status: approvalsStatusEnum("status").notNull().default("pending"),
  isTest: boolean("is_test").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true, mode: "date" }),
});

// One row per store's external connection (Shopify via merchant-created
// custom app, or manual/CSV order sync). Only a token fingerprint is
// stored — never a raw access token.
export const connections = pgTable("connections", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").notNull(),
  method: connectionsMethodEnum("method").notNull(),
  status: connectionsStatusEnum("status").notNull().default("disconnected"),
  shopDomain: text("shop_domain").notNull().default(""),
  scopes: text("scopes").notNull().default(""),
  tokenFingerprint: text("token_fingerprint"),
  connectedAt: timestamp("connected_at", { withTimezone: true, mode: "date" }),
  disconnectedAt: timestamp("disconnected_at", {
    withTimezone: true,
    mode: "date",
  }),
});

// Test-mode subscription per store. test_mode is always true: no real
// charge can ever be created from this product. Real billing runs
// externally (Stripe/Paddle) once the owner approves it.
export const subscriptions = pgTable("subscriptions", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").notNull(),
  plan: subscriptionsPlanEnum("plan").notNull(),
  status: subscriptionsStatusEnum("status").notNull().default("trialing"),
  testMode: boolean("test_mode").notNull().default(true),
  periodStart: timestamp("period_start", {
    withTimezone: true,
    mode: "date",
  }).notNull(),
  periodEnd: timestamp("period_end", { withTimezone: true, mode: "date" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const billingCharges = pgTable("billing_charges", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").notNull(),
  kind: billingChargesKindEnum("kind").notNull(),
  description: text("description").notNull().default(""),
  amountCents: integer("amount_cents").notNull().default(0),
  status: text("status").notNull().default("test_simulated"),
  testMode: boolean("test_mode").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const onboardingSteps = pgTable("onboarding_steps", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").notNull(),
  stepKey: text("step_key").notNull(),
  completed: boolean("completed").notNull().default(false),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
});

export const widgetConfigs = pgTable("widget_configs", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  greeting: text("greeting").notNull().default(""),
  accentColor: text("accent_color").notNull().default("#0e6b5c"),
  buttonLabel: text("button_label").notNull().default("Chat with us"),
});

// Operator-side business data (the SaaS business itself, not tenant data).
export const prospects = pgTable("prospects", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  segment: text("segment").notNull().default(""),
  fitScore: integer("fit_score").notNull().default(0),
  status: prospectsStatusEnum("status").notNull().default("not_contacted"),
  evidence: text("evidence").notNull().default(""),
  needSummary: text("need_summary").notNull().default(""),
  contactChannel: text("contact_channel").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const campaignDrafts = pgTable("campaign_drafts", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  kind: campaignDraftsKindEnum("kind").notNull(),
  channel: text("channel").notNull().default("Email"),
  body: text("body").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

// Persisted results of the in-artifact security/regression suites, so the
// evidence survives reloads and is visible to the operator.
export const testRuns = pgTable("test_runs", {
  id: serial("id").primaryKey(),
  suite: text("suite").notNull(),
  total: integer("total").notNull().default(0),
  passed: integer("passed").notNull().default(0),
  resultsJson: text("results_json").notNull().default("[]"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  label: text("label").notNull(),
  detail: text("detail").notNull().default(""),
  status: tasksStatusEnum("status").notNull().default("todo"),
  sort: integer("sort").notNull().default(0),
});
