// CLI: clean re-seed of the Postgres database for the standalone
// multi-tenant AI support SaaS.
//
//   DATABASE_URL=postgres://... npx tsx server/src/seed.ts
//   # or, compiled:  DATABASE_URL=postgres://... node dist/seed.js
//
// What it seeds (and nothing else):
//   1. The demo tenant Northwind Outdoors (the product demo store from
//      the artifact's createDemoTenant action): one merchant account
//      (demo@northwind.example), one demo store, its widget config and
//      the four demo orders #1001–#1004, plus the two demo conversations
//      and the pending return approval for #1004 that make the demo
//      explorable end to end.
//   2. The 20 verified prospects (lead-database.xlsx, research of
//      2026-11-27), all "not_contacted".
//   3. The 6 campaign drafts (one-follow-up rule).
//   4. The 12 operator tasks.
//
// What it NEVER seeds: probe/test tenants, probe orders (e.g. PROBE-1),
// test conversations, sessions, login attempts, or any password hash
// copied from the artifact database. The demo merchant password is
// taken from DEMO_MERCHANT_PASSWORD; if that is unset, a random one is
// generated and printed ONCE to stdout — it is never written into the
// repo. This is a clean re-seed, not a data migration.
//
// Idempotent: every section checks for its rows by natural key
// (email / store+order number / prospect name / draft name / task
// label) and skips what already exists, so running it twice does not
// duplicate anything. It never deletes or overwrites existing rows.

import { randomBytes, pbkdf2Sync } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "./db.js";
import * as schema from "./schema.js";

// Must match the artifact exactly: PBKDF2-HMAC-SHA256, 100,000
// iterations, 256-bit output, 16-byte hex salt.
const PBKDF2_ITERATIONS = 100_000;

function hashPassword(password: string, salt: string): string {
  return pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, "sha256").toString(
    "hex",
  );
}

function randomSalt(): string {
  return randomBytes(16).toString("hex");
}

// ---------------------------------------------------------------------------
// Demo tenant — Northwind Outdoors (from createDemoTenant in the artifact)
// ---------------------------------------------------------------------------

const DEMO_EMAIL = "demo@northwind.example";

async function seedDemoTenant(): Promise<{ created: boolean; storeId: number }> {
  const existing = await db
    .select()
    .from(schema.accounts)
    .where(eq(schema.accounts.email, DEMO_EMAIL))
    .limit(1);
  if (existing[0]) {
    const stores = await db
      .select()
      .from(schema.stores)
      .where(eq(schema.stores.accountId, existing[0].id))
      .limit(1);
    console.log(`Demo tenant already exists (${DEMO_EMAIL}); skipping.`);
    return { created: false, storeId: stores[0]?.id ?? 0 };
  }

  const password = process.env.DEMO_MERCHANT_PASSWORD ?? randomBytes(16).toString("hex");
  if (!process.env.DEMO_MERCHANT_PASSWORD) {
    console.log(
      "DEMO_MERCHANT_PASSWORD was not set — generated a random demo merchant password (printed once, not stored anywhere):",
    );
    console.log(`  demo merchant ${DEMO_EMAIL} password: ${password}`);
  }
  if (password.length < 12) {
    throw new Error(
      "DEMO_MERCHANT_PASSWORD must be at least 12 characters (the product requires 12+ characters mixing letters and numbers).",
    );
  }

  const salt = randomSalt();
  const inserted = await db
    .insert(schema.accounts)
    .values({
      businessName: "Northwind Outdoors (demo)",
      email: DEMO_EMAIL,
      passwordHash: hashPassword(password, salt),
      passwordSalt: salt,
    })
    .returning();
  const account = inserted[0];
  if (!account) throw new Error("Could not create the demo merchant account.");

  const storeIns = await db
    .insert(schema.stores)
    .values({
      accountId: account.id,
      name: "Northwind Outdoors",
      domain: "northwind-outdoors.example",
      platform: "shopify",
      plan: "starter",
      monthlyCap: 300,
      planPrice: 49,
      returnsWindowDays: 30,
      returnsPolicy:
        "Northwind Outdoors accepts returns within 30 days of delivery for unused items in original packaging. Start a return here in chat and the team will approve it before you send anything back.",
      refundPolicy:
        "Refunds are reviewed by the Northwind team within 2 business days and returned to the original payment method. The support agent records requests only — it never issues refunds itself.",
      shippingPolicy:
        "Orders ship within 1–2 business days. Standard delivery takes 3–5 business days; tracking is emailed as soon as the carrier collects the parcel.",
      supportEmail: "support@northwind.example",
      isDemo: true,
    })
    .returning();
  const store = storeIns[0];
  if (!store) throw new Error("Could not create the demo store.");

  const demoOrders = [
    { orderNumber: "1001", customerName: "Alex Rivers", customerEmail: "alex@example.com", status: "in_transit" as const, items: "Trail Jacket — Forest, size M", carrier: "DHL", trackingNumber: "DHL-884120", totalCents: 12900, placedOn: "2026-11-24" },
    { orderNumber: "1002", customerName: "Priya Nair", customerEmail: "priya@example.com", status: "delivered" as const, items: "Merino Base Layer x2", carrier: "UPS", trackingNumber: "1Z-552010", totalCents: 8400, placedOn: "2026-11-20" },
    { orderNumber: "1003", customerName: "Sam Whitfield", customerEmail: "sam@example.com", status: "processing" as const, items: "Insulated Bottle 1L", carrier: null, trackingNumber: null, totalCents: 3200, placedOn: "2026-11-26" },
    { orderNumber: "1004", customerName: "Jordan Lee", customerEmail: "jordan@example.com", status: "return_requested" as const, items: "Trail Shoes — size 10", carrier: "DHL", trackingNumber: "DHL-901177", totalCents: 11900, placedOn: "2026-11-18" },
  ];
  for (const o of demoOrders) {
    await db.insert(schema.orders).values({
      storeId: store.id,
      orderNumber: o.orderNumber,
      customerName: o.customerName,
      customerEmail: o.customerEmail,
      status: o.status,
      items: o.items,
      carrier: o.carrier,
      trackingNumber: o.trackingNumber,
      totalCents: o.totalCents,
      placedOn: o.placedOn,
      isTest: true,
    });
  }

  await db.insert(schema.widgetConfigs).values({
    storeId: store.id,
    enabled: true,
    greeting: "Hi! Ask me about your order, returns or refunds.",
    accentColor: "#0e6b5c",
    buttonLabel: "Chat with us",
  });

  // The demo fixture's two conversations (mirrors the earlier MVP
  // fixture): one resolved order-status chat, one escalated return chat
  // with its pending approval for #1004.
  const convA = await db
    .insert(schema.conversations)
    .values({
      storeId: store.id,
      customerName: "Alex Rivers",
      customerEmail: "alex@example.com",
      intent: "order_status",
      status: "resolved",
      isTest: true,
    })
    .returning();
  const convB = await db
    .insert(schema.conversations)
    .values({
      storeId: store.id,
      customerName: "Jordan Lee",
      customerEmail: "jordan@example.com",
      intent: "return",
      status: "awaiting_approval",
      isTest: true,
    })
    .returning();
  if (convA[0]) {
    await db.insert(schema.messages).values([
      { conversationId: convA[0].id, sender: "customer", body: "Hi, where is order #1001? My email is alex@example.com" },
      { conversationId: convA[0].id, sender: "agent", body: "Thanks — I found order #1001. It is on its way with DHL (tracking DHL-884120). Items: Trail Jacket — Forest, size M. Placed on 2026-11-24, total $129.00. Anything else about this order?" },
    ]);
  }
  if (convB[0]) {
    await db.insert(schema.messages).values([
      { conversationId: convB[0].id, sender: "customer", body: "I'd like to return order #1004, the shoes are too small. jordan@example.com" },
      { conversationId: convB[0].id, sender: "agent", body: "Thanks — I've verified order #1004 and recorded your return request. It's now with the Northwind Outdoors team for a decision; they'll update you here. I haven't changed the order itself." },
    ]);
    await db.insert(schema.approvals).values({
      storeId: store.id,
      conversationId: convB[0].id,
      type: "return_request",
      orderNumber: "1004",
      customerEmail: "jordan@example.com",
      summary: "return request requested via support chat for order #1004. Recorded only — no order was changed.",
      status: "pending",
      isTest: true,
    });
  }

  console.log(`Demo tenant created: ${DEMO_EMAIL} / Northwind Outdoors (4 demo orders).`);
  return { created: true, storeId: store.id };
}

// ---------------------------------------------------------------------------
// Operator business data — 20 verified prospects, 6 drafts, 12 tasks
// (from the artifact's seedBusinessData, extended from 10 to the full 20
// verified prospects in lead-database.xlsx, research of 2026-11-27).
// Revenue is not publicly verifiable for any prospect and is not claimed.
// No prospect has been contacted.
// ---------------------------------------------------------------------------

type ProspectSeed = {
  name: string;
  segment: string;
  fitScore: number;
  evidence: string;
  needSummary: string;
  contactChannel: string;
  notes: string;
};

const PROSPECTS: ProspectSeed[] = [
  {
    name: "Eugenie Detroit",
    segment: "Women's boutique apparel (Detroit, MI)",
    fitScore: 5,
    evidence: "Shopify checkout policy page: “We are a small team, so please be patient with us”; ships in 2–3 business days, tracking email on dispatch; 14-day returns, all returns must be authorised; in-store + online.",
    needSummary: "Shipping, tracking and returns are the core FAQ load. Small-team capacity constraint is stated publicly.",
    contactChannel: "orders@eugeniedetroit.com (returns/shipping); hello@eugeniedetroit.com (general)",
    notes: "Wave 1 — first contact needs owner approval.",
  },
  {
    name: "Tropics Lifestyle Coffee",
    segment: "Specialty coffee, small-batch roasted (San Antonio, TX)",
    fitScore: 5,
    evidence: "“Powered by Shopify” footer; founder-created art, roasted when ordered by Oregon roasters; free shipping over $59, $4.99 under $59; Shipping / Returns & Refunds / Cancellation policies in footer; Mon–Fri 9:00–4:30 Central.",
    needSummary: "Shipping thresholds, returns/refunds and cancellations are core policies. Roast-when-ordered adds order-status questions. Subscriptions are out of v1 scope — qualify that.",
    contactChannel: "hello@tropicslifestylecoffee.com; phone 760-876-7427",
    notes: "Wave 1 — first contact needs owner approval.",
  },
  {
    name: "Asavue",
    segment: "Women's mature wear, men's functional apparel, corsets & accessories",
    fitScore: 5,
    evidence: "Own FAQ: “secure global payments powered by Shopify Payments”; orders@asavue.com for payment failures, refund delays and order/shipping problems; 1–4 business-day processing, 3–7 day transit; 14-day personal returns, 30-day quality returns, 90-day warranty; replies in 1–5 business days.",
    needSummary: "FAQ is almost entirely order / shipping / returns. 1–5 business-day reply time signals a support bottleneck — highest WISMO concentration in the list.",
    contactChannel: "orders@asavue.com",
    notes: "Wave 1 — first contact needs owner approval. Re-check 2026-11-29: orders@asavue.com was NOT re-seen — re-confirm it on Asavue's FAQ before sending.",
  },
  {
    name: "Sole Mate",
    segment: "Modular footwear (Dubai, UAE)",
    fitScore: 4,
    evidence: "Own terms: “Our storefront is powered by Shopify”; UAE standard shipping AED 20, free over AED 100, 1–3 business days; 14-day returns, defective/incorrect items within 48 hours; COD available.",
    needSummary: "Clear shipping (AED 20 / free over AED 100) and returns load, plus sizing/compatibility questions from a modular product.",
    contactChannel: "info@solemate.ae",
    notes: "",
  },
  {
    name: "Brandless",
    segment: "Children's products (Ajman, UAE)",
    fitScore: 4,
    evidence: "Own terms: “Brandless is powered by Shopify”; delivers to all seven emirates only, prices in AED; Shipping & Delivery and Return & Refund policies linked; contact address in Ajman.",
    needSummary: "Delivery and returns policies for a single-market (UAE-only) physical-goods store. Simpler shipping geography suits v1.",
    contactChannel: "hello@brandless.ae; +971 58 139 3965",
    notes: "",
  },
  {
    name: "Angelico",
    segment: "Accessories (warranty/repair FAQ; exact product range not stated on the FAQ page)",
    fitScore: 4,
    evidence: "Own FAQ: “safe checkout experience (powered by Shopify)”; domestic shipping up to 5 business days, foreign up to 14; free shipping for large domestic orders; warranty against manufacturer defects, notify within 30 days.",
    needSummary: "Domestic vs. foreign shipping-time questions (5 vs. 14 business days) and warranty/defect process — classic WISMO pattern.",
    contactChannel: "customercare@angelico.ae; +971 4 228 1886",
    notes: "",
  },
  {
    name: "Candle Shack",
    segment: "Candle-making supplies — waxes, fragrance oils, wicks (Scotland, UK; B2B + consumer)",
    fitScore: 4,
    evidence: "Own terms (updated 12 Sep 2025): “We use Shopify to power our store”; “EU customers: please use our single Shopify Markets store”; Shipping Policy, Returns & Refund Policy, dispatch/tracking; support email in two places.",
    needSummary: "Dispatch/tracking and returns load across UK + EU storefronts. B2B customers add order-status volume. Storefront-routing questions (UK vs. EU stock) also recur.",
    contactChannel: "support@candle-shack.co.uk; +44 1324 238032",
    notes: "",
  },
  {
    name: "Buy Natural Skin Care",
    segment: "Natural / organic skincare retailer (US)",
    fitScore: 4,
    evidence: "Own FAQ: “All credit card information is protected through SHOPIFY… using Shopify”; service@buynaturalskincare.com and 1-855-888-7546 throughout; same-day shipping before 2pm MST, USPS 1–4 days; free US shipping over $30; order cancellation, shipment confirmation email, damaged-product returns; esthetician on staff.",
    needSummary: "Strongest WISMO FAQ of the ten — shipping, tracking/confirmation, cancellation and returns all in one page, all answerable from order data.",
    contactChannel: "service@buynaturalskincare.com; 1-855-888-7546; hours Mon–Fri 8am–5pm MST",
    notes: "",
  },
  {
    name: "RejuvaLife",
    segment: "Skincare (US)",
    fitScore: 3,
    evidence: "Own policies: “Payment information processed through Shopify”, data shared with Shopify; UPS shipping, tracking by email/SMS; 14-day returns for unopened products, return authorisation required; lost/delayed/damaged package process asks for the order number; subscriptions (30/60/90-day).",
    needSummary: "Policy shape is ideal WISMO/returns (order-number lookup for lost/delayed/damaged UPS deliveries), but current volume may be near zero if pre-launch.",
    contactChannel: "contactsupport@rejuvalife.md",
    notes: "Store shows pre-launch language — timing may be early; re-check before any approved outreach.",
  },
  {
    name: "Fable Pets",
    segment: "Dog gear — leashes, crates, enrichment toys (US)",
    fitScore: 3,
    evidence: "Own product FAQ: tracking email once fulfilled, crates delivered in purchase order, warranty claims need order number + photos to help@fablepets.com; free US shipping on non-furniture items, 30-day returns on non-furniture; Shop Pay / Shopify app (AgentReady) profile for the store; public Instagram comments in 2025 about delayed orders and lack of shipping updates.",
    needSummary: "Real, public shipping-delay pain — delayed orders and lack of shipping updates reported publicly in 2025. Strongest live WISMO pain signal in the list.",
    contactChannel: "help@fablepets.com",
    notes: "Larger brand; public shipping-delay complaints suggest support load, but it may already have a support team.",
  },
  {
    name: "Jack Be Nimble Candles",
    segment: "Hand-poured soy candles, small-batch",
    fitScore: 5,
    evidence: "Terms of Service: “Our store is hosted by Shopify Inc.”; orders ship in 2–3 business days, tracking updates may take up to 5 days to appear; damages must be emailed within 5 days with photos; returns/exchanges within 60 days with proof of purchase; order changes/cancellations not guaranteed once placed.",
    needSummary: "Small-batch maker with a detailed shipping / tracking / damage / returns workflow — the exact WISMO load this product answers.",
    contactChannel: "hello@jackbenimblecandles.com",
    notes: "Wave 4 — Template A only if approval is given.",
  },
  {
    name: "Influence Boutique",
    segment: "Women's boutique apparel",
    fitScore: 4,
    evidence: "Refund Policy: “As a small boutique…”; online purchases exchanged/returned for store credit within 7 days of delivery; returns need approval via email; “All payments are processed securely via Shopify”.",
    needSummary: "Returns-approval workflow (store credit, 7 days, email approval) is the core load.",
    contactChannel: "info@influence-boutique.com",
    notes: "Wave 4 — Template A only if approval is given. Caveat: returns are store credit only, no refunds.",
  },
  {
    name: "Aimaleigh's Boutique",
    segment: "Women's gift shop & clothing boutique (Chesapeake, VA)",
    fitScore: 4,
    evidence: "Payment/Shipping/Returns page: “All orders should have a tracking number emailed. Can’t find it? … email hello@aimaleighsboutique.com”; 7-day returns, store credit only; defective items emailed within 3 business days, reply within 48 business hours; “Credit card processing company Shopify”.",
    needSummary: "Tracking-missing and defective-item emails are textbook WISMO volume.",
    contactChannel: "hello@aimaleighsboutique.com",
    notes: "Wave 4 — Template A only if approval is given. Caveat: also a physical storefront with local pickup.",
  },
  {
    name: "El Dopa Luxe",
    segment: "Luxury hand-poured scented candles (Long Island, NY)",
    fitScore: 4,
    evidence: "Homepage + policies: “payments are processed securely via Shopify Payments / Stripe”; 3–5 business day processing; damaged items emailed within 48 hours with order number + photo; cancellations within 12 hours; refunds in 5–7 business days; “we respond within 1–2 business days”.",
    needSummary: "Damage claims, cancellations and refunds all routed by email with order numbers.",
    contactChannel: "hello@eldopaluxe.com",
    notes: "Wave 4 — Template A only if approval is given. Caveat: founded 2025 — very new, order volume may still be low.",
  },
  {
    name: "Pawsome Doggie",
    segment: "Pet bakery & supplies (Downers Grove, IL)",
    fitScore: 4,
    evidence: "Store Policies: “Our store is hosted on Shopify Inc.”; 30-day returns, proof of purchase required; late/missing refunds process ends with “please contact us at info@pawsomedoggie.com”; exchanges only for defective/damaged items.",
    needSummary: "Full returns/refund workflow; late/missing refund queries routed to email.",
    contactChannel: "info@pawsomedoggie.com",
    notes: "Wave 4 — Template A only if approval is given. Caveat: perishable food items are non-returnable.",
  },
  {
    name: "BestBuddies Pets Shop",
    segment: "Pet shop (UAE)",
    fitScore: 4,
    evidence: "Refund & Return Policy (on a Shopify subdomain): 3-day return window, returns need prior approval by email; courier collection for 25 AED; damaged/incorrect items to be reported right away; refunds notified on approval/rejection.",
    needSummary: "Approval-first returns with courier collection — the approval queue is the core value.",
    contactChannel: "info@bestbuddies.ae",
    notes: "Wave 4 — Template A only if approval is given. Caveat: also sells live animals (1-day livestock returns) — that support is out of scope; qualify first.",
  },
  {
    name: "Elixir Skincare Co.",
    segment: "Plant-based nail & cuticle care (Miami, FL)",
    fitScore: 4,
    evidence: "Homepage FAQ: orders processed 1–2 business days, arrive 3–5, “You get tracking once it ships”; returns on unused/unopened products within 14 days. Terms: “Elixir Skincare Co. is powered by Shopify… hosted on Shopify”.",
    needSummary: "Clean order-status + returns FAQ — tracking, delivery time, returns.",
    contactChannel: "support@elixirskincareco.com",
    notes: "Wave 4 — Template A only if approval is given. Caveat: single-product-line brand (Nailixir); narrow catalogue.",
  },
  {
    name: "PSA Skincare",
    segment: "Skincare (US/UK/EU)",
    fitScore: 3,
    evidence: "FAQs page: “Our checkout is powered by Shopify”; “How do I track my order?”, late tracking, lost packages, damaged/wrong items, 30-day returns, order changes/cancellations — every answer routes the customer to email with their order number.",
    needSummary: "Strongest WISMO FAQ of this batch — every answer routes to email with an order number.",
    contactChannel: "hello@psaskincare.group",
    notes: "Wave 4 — Template A only if approval is given and size is confirmed. Caveat: multi-region fulfilment (NJ warehouse + Amazon UK/EU), rewards club and subscriptions — likely larger than the ICP; confirm size on first contact.",
  },
  {
    name: "Romvera Pets",
    segment: "Pet essentials — grooming, toys, hoodies (dogs & cats)",
    fitScore: 3,
    evidence: "Homepage: “Pay with … Shop Pay … through Shopify’s secure checkout”; free tracked US shipping; 30-day returns; “Track your order” link; “Email support@romvera.com and we’ll reply within 1–2 business days”.",
    needSummary: "Tracking and delivery-time questions front and centre; long international fulfilment times drive “where is my order?” volume.",
    contactChannel: "support@romvera.com",
    notes: "Wave 4 — Template A only if approval is given and operation is confirmed. Caveat: some products ship from an international fulfilment partner in 8–20 business days (dropship-style); brand appears very new (social posts from Oct 2026).",
  },
  {
    name: "Hangry Skin",
    segment: "Skincare",
    fitScore: 3,
    evidence: "Shipping Policy: free worldwide shipping, processing 24–48 hours, delivery 5–21 business days, delayed/lost package review process; Legal page: “Hangry Skin is powered by Shopify”; 30-day money-back guarantee on eligible purchases.",
    needSummary: "Long delivery windows (5–21 days) are exactly when “where is my order?” questions pile up.",
    contactChannel: "support@hangryskin.com",
    notes: "Wave 4 — Template A only if approval is given and operation is confirmed. Caveat: 5–21 day worldwide delivery suggests a fulfilment-partner model; verify the operation is a real small business before approaching.",
  },
];

const DRAFTS: Array<{
  name: string;
  kind: "outreach" | "followup" | "demo" | "checkin" | "exit_survey";
  channel: string;
  body: string;
}> = [
  {
    name: "First-touch email (personalised per prospect)",
    kind: "outreach",
    channel: "Email",
    body: "Subject: Quick idea for {{store}}'s order & returns questions\n\nHi {{name}} — I noticed {{store}} handles shipping and returns questions through a public support inbox. I built a standalone AI support agent for independent stores that answers order-status, returns and refund-policy questions instantly — after verifying the customer's email — and hands everything else to you. It never issues a refund or changes an order without your approval.\n\nWorth a 15-minute look at a working demo with test orders?\n\n— Draft only. Sending requires the owner's explicit approval; the full pack holds a personalised version for each of the 10 prospects.",
  },
  {
    name: "The one follow-up (only follow-up permitted)",
    kind: "followup",
    channel: "Email",
    body: "Hi {{name}} — floating this back up once. The demo uses test orders, so you can try the exact questions your customers ask, including a wrong-email attempt (it refuses — order details are email-gated). If the timing is wrong, no hard feelings and I won't chase.\n\n— Draft only. The campaign rule is ONE follow-up per prospect, ever. Requires owner approval to send.",
  },
  {
    name: "20-minute demo script",
    kind: "demo",
    channel: "Video call",
    body: "1) Open the demo tenant (Northwind Outdoors, test orders #1001–#1004). 2) As a customer: ask for order #1001 with the right email — instant status + tracking. 3) Repeat with a wrong email — identical generic refusal; nothing leaks, not even whether the order exists. 4) Ask for a refund — the agent records a request; show it landing in the approval queue. 5) Approve it as the merchant; show the customer conversation updating. 6) Show tenant isolation: a second account cannot see any of it. 7) Pricing: $49 Starter / $69 annual–$79 monthly Growth, 14-day trial, billed externally (Stripe/Paddle) — no App Store needed. 8) Close: offer the guided ~30-minute setup (merchant-created custom app in their own Shopify, or manual order sync for non-Shopify stores).",
  },
  {
    name: "Trial check-in — day 7",
    kind: "checkin",
    channel: "Email",
    body: "Hi {{name}} — one week into the trial: the agent has handled {{resolved}} conversations so far. Anything it got wrong, or a question type you'd like it to cover? Reply here and I'll adjust the policies with you.\n\n— Draft only; sent only to real trial merchants with approval.",
  },
  {
    name: "Trial check-in — day 13 (before billing starts)",
    kind: "checkin",
    channel: "Email",
    body: "Hi {{name}} — your trial ends tomorrow. If you do nothing, billing starts at {{plan_price}}/mo through your chosen billing route; cancel in the dashboard before then and you pay $0. Happy to extend the conversation first if you have questions.\n\n— Draft only; sent only to real trial merchants with approval.",
  },
  {
    name: "Exit question (after a no)",
    kind: "exit_survey",
    channel: "Email",
    body: "Thanks for looking, {{name}}. One question so I build the right thing: was it timing, price, trust in an AI answering customers, or something else? A one-line reply genuinely helps.\n\n— Draft only; one message, no sequence after it.",
  },
];

const TASKS: Array<{
  label: string;
  detail: string;
  status: "done" | "in_progress" | "blocked" | "todo";
  sort: number;
}> = [
  { label: "Standalone multi-tenant architecture", detail: "Merchant accounts own stores; every merchant action is filtered server-side to the caller's account. One shared codebase serves all tenants.", status: "done", sort: 1 },
  { label: "Merchant registration, login and sessions", detail: "PBKDF2-HMAC-SHA256 password hashes with per-account salts; passwords must be 12+ characters mixing letters and numbers; sign-in locks for 15 minutes after 5 consecutive failures; 256-bit session tokens stored hash-only, 12h expiry, revocable at logout. Widget conversation tokens expire 24h after the last message (sliding).", status: "done", sort: 2 },
  { label: "AI support widget with email-gated verification", detail: "Order status, shipping, returns and policy questions. Single gated lookup; one generic failure for wrong/missing/unknown; 3 failures lock and escalate; refunds/returns/cancellations recorded only after verification, decided only by the merchant.", status: "done", sort: 3 },
  { label: "Security & journey suites (in-artifact, runnable)", detail: "22 verification cases, 18 tenant/auth cases, 10 end-to-end journey cases. Suites execute against the action layer directly — they are not raw-HTTP tests; that limitation is stated on the Security tab.", status: "done", sort: 4 },
  // Updated from the artifact's "10 verified" — the seed now holds all 20.
  { label: "Prospect pipeline — 20 verified, none contacted", detail: "From the Nov 2026 direct-sales research (lead-database.xlsx). Statuses enforce the approval rule server-side: 'contacted' is impossible before 'contact approved'. No send capability exists anywhere in this product.", status: "done", sort: 5 },
  { label: "Test-mode billing + external billing prep", detail: "Trials, plan changes and invoice simulation run in test mode only. Real billing route (not activated): Stripe Billing PAYG 3.6% + $0.30 ($49 keeps $46.94) or Paddle MoR 5% + $0.50 ($49 keeps $46.05). Lemon Squeezy closed to new sign-ups — do not use.", status: "done", sort: 6 },
  { label: "Business autopilot workflows", detail: "Onboarding checklist auto-detects progress from live data; support handoff inbox and approval queue are live; retention check-in drafts (day 7 / day 13) and the exit question are in the campaign pack.", status: "in_progress", sort: 7 },
  { label: "Real Shopify live API test", detail: "Blocked on an owner decision (no spend): create a free Shopify Partner account + development store, then test the merchant-created custom-app route (read_orders, read_fulfillments) against a real store. No distribution method has been selected — that choice is irreversible per app and stays with the owner.", status: "blocked", sort: 8 },
  { label: "WhatsApp Business control channel", detail: "Muse has one WhatsApp side-chat provider; the owner links their Business number in the Muse app (status: unlinked). That gives owner↔Muse chat at $0. Messaging customers would need the WhatsApp Business Platform (WABA, dedicated number, verification, webhook, per-message charges after 1,000 free service messages/month) — not set up, not approved.", status: "blocked", sort: 9 },
  { label: "First prospect contact (wave 1)", detail: "Eugenie Detroit, Tropics Lifestyle Coffee, Asavue. Drafts are ready and personalised in the campaign pack. Blocked on the owner's explicit approval — nobody has been contacted.", status: "blocked", sort: 10 },
  { label: "Production launch readiness", detail: "Before real merchant data: legal review of privacy/data-processing terms, production auth hardening (session tokens are in browser localStorage today), edge rate limiting, and a live-store integration test. The product is not approved for production on demo credentials alone.", status: "blocked", sort: 11 },
  { label: "Pre-outreach prep", detail: "Re-check wave-1 prospects (contact email, catalogue, existing helpdesk widget), record the 2-minute demo video, prepare the $49/mo invoice template with free tools.", status: "todo", sort: 12 },
];

async function seedBusinessData(): Promise<void> {
  const existingProspects = await db.select({ name: schema.prospects.name }).from(schema.prospects);
  const prospectNames = new Set(existingProspects.map((p) => p.name));
  let addedProspects = 0;
  for (const p of PROSPECTS) {
    if (prospectNames.has(p.name)) continue;
    await db.insert(schema.prospects).values({
      name: p.name,
      segment: p.segment,
      fitScore: p.fitScore,
      status: "not_contacted",
      evidence: p.evidence,
      needSummary: p.needSummary,
      contactChannel: p.contactChannel,
      notes: p.notes,
    });
    addedProspects++;
  }

  const existingDrafts = await db.select({ name: schema.campaignDrafts.name }).from(schema.campaignDrafts);
  const draftNames = new Set(existingDrafts.map((d) => d.name));
  let addedDrafts = 0;
  for (const d of DRAFTS) {
    if (draftNames.has(d.name)) continue;
    await db.insert(schema.campaignDrafts).values(d);
    addedDrafts++;
  }

  const existingTasks = await db.select({ label: schema.tasks.label }).from(schema.tasks);
  const taskLabels = new Set(existingTasks.map((t) => t.label));
  let addedTasks = 0;
  for (const t of TASKS) {
    if (taskLabels.has(t.label)) continue;
    await db.insert(schema.tasks).values(t);
    addedTasks++;
  }

  console.log(
    `Business data: +${addedProspects} prospects, +${addedDrafts} campaign drafts, +${addedTasks} tasks ` +
      `(totals now ${prospectNames.size + addedProspects} / ${draftNames.size + addedDrafts} / ${taskLabels.size + addedTasks}).`,
  );
}

async function main(): Promise<void> {
  await seedDemoTenant();
  await seedBusinessData();
  console.log("Seed complete.");
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error("Seed failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
