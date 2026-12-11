-- Fresh Postgres schema for the standalone multi-tenant AI support SaaS.
--
-- Ported from the artifact's SQLite migrations
-- (drizzle/0002_multi_tenant_saas_tables.sql +
--  drizzle/0003_login_lockout_and_conversation_token_expiry.sql;
--  the artifact's 0001 created a placeholder `entries` table that was
--  dropped in 0002 and is NOT recreated here).
--
-- Idempotent: safe to run more than once (IF NOT EXISTS everywhere;
-- enum types are created inside DO blocks that swallow duplicate_object).
-- No foreign keys, matching the original design — tenancy is enforced
-- in the server code, not by the database.
-- Run with: server/src/migrate.ts (or psql -f this file).

-- ---------------------------------------------------------------------------
-- Enum types (drizzle-kit naming convention: <table>_<column>).
-- In SQLite these were TEXT columns with a CHECK-style enum list; in
-- Postgres they become native enum types, which enforce the same value
-- set at the database level.
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE "public"."stores_platform" AS ENUM('shopify', 'woocommerce', 'other', 'manual');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."stores_plan" AS ENUM('starter', 'growth');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."orders_status" AS ENUM('processing', 'in_transit', 'delivered', 'return_requested');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."conversations_status" AS ENUM('open', 'resolved', 'escalated', 'awaiting_approval');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."messages_sender" AS ENUM('customer', 'agent', 'merchant', 'system');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."approvals_type" AS ENUM('refund_request', 'return_request', 'cancellation_request');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."approvals_status" AS ENUM('pending', 'approved', 'denied');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."connections_method" AS ENUM('shopify_custom_app', 'manual_sync');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."connections_status" AS ENUM('connected', 'disconnected');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."subscriptions_plan" AS ENUM('starter', 'growth');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."subscriptions_status" AS ENUM('trialing', 'active', 'cancelled');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."billing_charges_kind" AS ENUM('trial_start', 'plan_change', 'invoice_simulation', 'cancellation');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."prospects_status" AS ENUM('not_contacted', 'contact_approved', 'contacted', 'excluded');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."campaign_drafts_kind" AS ENUM('outreach', 'followup', 'demo', 'checkin', 'exit_survey');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."tasks_status" AS ENUM('done', 'in_progress', 'blocked', 'todo');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- ---------------------------------------------------------------------------
-- Tables (17). Same names, columns and defaults as the SQLite original.
-- INTEGER PRIMARY KEY AUTOINCREMENT -> serial (drizzle `serial()`; this is
-- what drizzle-kit generates from server/src/schema.ts, so the migration
-- and the schema stay in agreement — `drizzle-kit check` reports no drift);
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "accounts" (
  "id" serial PRIMARY KEY,
  "business_name" text NOT NULL,
  "email" text NOT NULL,
  "password_hash" text NOT NULL,
  "password_salt" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "login_attempts" (
  "id" serial PRIMARY KEY,
  "email" text NOT NULL,
  "failures" integer NOT NULL DEFAULT 0,
  "locked_until" timestamp with time zone,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "login_attempts_email_unique" ON "login_attempts" ("email");

CREATE TABLE IF NOT EXISTS "sessions" (
  "id" serial PRIMARY KEY,
  "account_id" integer NOT NULL,
  "token_hash" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "revoked" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "stores" (
  "id" serial PRIMARY KEY,
  "account_id" integer NOT NULL,
  "name" text NOT NULL,
  "domain" text NOT NULL DEFAULT '',
  "platform" "public"."stores_platform" NOT NULL DEFAULT 'manual',
  "plan" "public"."stores_plan" NOT NULL DEFAULT 'starter',
  "monthly_cap" integer NOT NULL DEFAULT 300,
  "plan_price" integer NOT NULL DEFAULT 49,
  "returns_window_days" integer NOT NULL DEFAULT 30,
  "returns_policy" text NOT NULL DEFAULT '',
  "refund_policy" text NOT NULL DEFAULT '',
  "shipping_policy" text NOT NULL DEFAULT '',
  "support_email" text NOT NULL DEFAULT '',
  "is_demo" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "orders" (
  "id" serial PRIMARY KEY,
  "store_id" integer NOT NULL,
  "order_number" text NOT NULL,
  "customer_name" text NOT NULL,
  "customer_email" text NOT NULL,
  "status" "public"."orders_status" NOT NULL DEFAULT 'processing',
  "items" text NOT NULL DEFAULT '',
  "carrier" text,
  "tracking_number" text,
  "total_cents" integer NOT NULL DEFAULT 0,
  "placed_on" text NOT NULL DEFAULT '',
  "is_test" boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS "conversations" (
  "id" serial PRIMARY KEY,
  "store_id" integer NOT NULL,
  "customer_name" text NOT NULL DEFAULT '',
  "customer_email" text NOT NULL DEFAULT '',
  "intent" text NOT NULL DEFAULT 'unknown',
  "access_token" text,
  "access_token_expires_at" timestamp with time zone,
  "status" "public"."conversations_status" NOT NULL DEFAULT 'open',
  "failed_verifications" integer NOT NULL DEFAULT 0,
  "is_test" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "messages" (
  "id" serial PRIMARY KEY,
  "conversation_id" integer NOT NULL,
  "sender" "public"."messages_sender" NOT NULL,
  "body" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "approvals" (
  "id" serial PRIMARY KEY,
  "store_id" integer NOT NULL,
  "conversation_id" integer,
  "type" "public"."approvals_type" NOT NULL,
  "order_number" text,
  "customer_email" text NOT NULL DEFAULT '',
  "summary" text NOT NULL DEFAULT '',
  "status" "public"."approvals_status" NOT NULL DEFAULT 'pending',
  "is_test" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "decided_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "connections" (
  "id" serial PRIMARY KEY,
  "store_id" integer NOT NULL,
  "method" "public"."connections_method" NOT NULL,
  "status" "public"."connections_status" NOT NULL DEFAULT 'disconnected',
  "shop_domain" text NOT NULL DEFAULT '',
  "scopes" text NOT NULL DEFAULT '',
  "token_fingerprint" text,
  "connected_at" timestamp with time zone,
  "disconnected_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "subscriptions" (
  "id" serial PRIMARY KEY,
  "store_id" integer NOT NULL,
  "plan" "public"."subscriptions_plan" NOT NULL,
  "status" "public"."subscriptions_status" NOT NULL DEFAULT 'trialing',
  "test_mode" boolean NOT NULL DEFAULT true,
  "period_start" timestamp with time zone NOT NULL,
  "period_end" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "billing_charges" (
  "id" serial PRIMARY KEY,
  "store_id" integer NOT NULL,
  "kind" "public"."billing_charges_kind" NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "amount_cents" integer NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'test_simulated',
  "test_mode" boolean NOT NULL DEFAULT true,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "onboarding_steps" (
  "id" serial PRIMARY KEY,
  "store_id" integer NOT NULL,
  "step_key" text NOT NULL,
  "completed" boolean NOT NULL DEFAULT false,
  "completed_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "widget_configs" (
  "id" serial PRIMARY KEY,
  "store_id" integer NOT NULL,
  "enabled" boolean NOT NULL DEFAULT false,
  "greeting" text NOT NULL DEFAULT '',
  "accent_color" text NOT NULL DEFAULT '#0e6b5c',
  "button_label" text NOT NULL DEFAULT 'Chat with us'
);

CREATE TABLE IF NOT EXISTS "prospects" (
  "id" serial PRIMARY KEY,
  "name" text NOT NULL,
  "segment" text NOT NULL DEFAULT '',
  "fit_score" integer NOT NULL DEFAULT 0,
  "status" "public"."prospects_status" NOT NULL DEFAULT 'not_contacted',
  "evidence" text NOT NULL DEFAULT '',
  "need_summary" text NOT NULL DEFAULT '',
  "contact_channel" text NOT NULL DEFAULT '',
  "notes" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "campaign_drafts" (
  "id" serial PRIMARY KEY,
  "name" text NOT NULL,
  "kind" "public"."campaign_drafts_kind" NOT NULL,
  "channel" text NOT NULL DEFAULT 'Email',
  "body" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "test_runs" (
  "id" serial PRIMARY KEY,
  "suite" text NOT NULL,
  "total" integer NOT NULL DEFAULT 0,
  "passed" integer NOT NULL DEFAULT 0,
  "results_json" text NOT NULL DEFAULT '[]',
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "tasks" (
  "id" serial PRIMARY KEY,
  "label" text NOT NULL,
  "detail" text NOT NULL DEFAULT '',
  "status" "public"."tasks_status" NOT NULL DEFAULT 'todo',
  "sort" integer NOT NULL DEFAULT 0
);
