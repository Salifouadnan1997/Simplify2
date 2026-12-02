-- ============================================================================
-- SIMPLIFY — PHASE 2: ARCHITECTURE CENTRALE & DÉCOUPLÉE DE MONÉTISATION
-- Migration 0021 (100% additive, idempotente, zéro altération des tables legacy)
-- ============================================================================

CREATE TABLE IF NOT EXISTS monetization_modules (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'core',
  icon_emoji TEXT NOT NULL DEFAULT '📦',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 0,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS monetization_providers (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  provider_type TEXT NOT NULL DEFAULT 'ai_llm',
  default_model TEXT,
  is_paid_external BOOLEAN NOT NULL DEFAULT TRUE,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  priority INTEGER NOT NULL DEFAULT 100,
  input_cost_per_1m_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  output_cost_per_1m_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  request_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  daily_soft_cap INTEGER,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS monetization_capabilities (
  code TEXT PRIMARY KEY,
  module_code TEXT NOT NULL REFERENCES monetization_modules(code) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  billing_mode TEXT NOT NULL DEFAULT 'FREE',
  is_free_by_policy BOOLEAN NOT NULL DEFAULT FALSE,
  is_ai_powered BOOLEAN NOT NULL DEFAULT FALSE,
  requires_external_api BOOLEAN NOT NULL DEFAULT FALSE,
  default_provider_code TEXT REFERENCES monetization_providers(code) ON DELETE SET NULL,
  credit_cost INTEGER NOT NULL DEFAULT 0,
  unit_label TEXT NOT NULL DEFAULT 'operation',
  estimated_unit_cost_usd_micros INTEGER NOT NULL DEFAULT 0,
  default_quota_period TEXT NOT NULL DEFAULT 'monthly',
  legacy_resource_key TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT monetization_capabilities_mode_check CHECK (
    billing_mode IN ('FREE', 'QUOTA', 'SUBSCRIPTION_INCLUDED', 'CREDITS', 'USAGE_METERED', 'HYBRID')
  ),
  CONSTRAINT monetization_capabilities_cost_non_negative CHECK (credit_cost >= 0)
);

CREATE INDEX IF NOT EXISTS idx_monetization_cap_module
  ON monetization_capabilities (module_code, status);
CREATE INDEX IF NOT EXISTS idx_monetization_cap_mode
  ON monetization_capabilities (billing_mode);

CREATE TABLE IF NOT EXISTS plan_capability_rules (
  id SERIAL PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  capability_code TEXT NOT NULL REFERENCES monetization_capabilities(code) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  billing_mode_override TEXT,
  quota_limit INTEGER,
  quota_period TEXT NOT NULL DEFAULT 'monthly',
  credit_cost_override INTEGER,
  priority_tier INTEGER NOT NULL DEFAULT 0,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT plan_capability_rules_plan_cap_key UNIQUE (plan_id, capability_code),
  CONSTRAINT plan_capability_rules_override_check CHECK (
    billing_mode_override IS NULL OR
    billing_mode_override IN ('FREE', 'QUOTA', 'SUBSCRIPTION_INCLUDED', 'CREDITS', 'USAGE_METERED', 'HYBRID')
  )
);

CREATE INDEX IF NOT EXISTS idx_plan_cap_rules_plan
  ON plan_capability_rules (plan_id);
CREATE INDEX IF NOT EXISTS idx_plan_cap_rules_cap
  ON plan_capability_rules (capability_code);

CREATE TABLE IF NOT EXISTS credit_packs (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  credits_amount INTEGER NOT NULL,
  price INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'XOF',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_popular BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INTEGER NOT NULL DEFAULT 0,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT credit_packs_positive_credits CHECK (credits_amount > 0),
  CONSTRAINT credit_packs_positive_price CHECK (price > 0)
);

CREATE TABLE IF NOT EXISTS credit_wallets (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  bonus_balance INTEGER NOT NULL DEFAULT 0,
  subscription_balance INTEGER NOT NULL DEFAULT 0,
  purchased_balance INTEGER NOT NULL DEFAULT 0,
  subscription_expires_at TIMESTAMPTZ,
  welcome_bonus_claimed_at TIMESTAMPTZ,
  total_granted INTEGER NOT NULL DEFAULT 0,
  total_consumed INTEGER NOT NULL DEFAULT 0,
  total_refunded INTEGER NOT NULL DEFAULT 0,
  legacy_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT credit_wallets_bonus_non_negative CHECK (bonus_balance >= 0),
  CONSTRAINT credit_wallets_subscription_non_negative CHECK (subscription_balance >= 0),
  CONSTRAINT credit_wallets_purchased_non_negative CHECK (purchased_balance >= 0)
);

CREATE TABLE IF NOT EXISTS credit_ledger_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bucket TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  amount_delta INTEGER NOT NULL,
  balance_after_bucket INTEGER NOT NULL,
  total_balance_after INTEGER NOT NULL,
  capability_code TEXT,
  operation_id TEXT,
  reference_id TEXT,
  payment_id INTEGER REFERENCES payments(id) ON DELETE SET NULL,
  provider_code TEXT,
  estimated_cost_usd_micros INTEGER NOT NULL DEFAULT 0,
  idempotency_key TEXT UNIQUE,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT credit_ledger_bucket_check CHECK (bucket IN ('bonus', 'subscription', 'purchased'))
);

CREATE INDEX IF NOT EXISTS idx_credit_ledger_user_created
  ON credit_ledger_entries (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_operation
  ON credit_ledger_entries (operation_id);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_reference
  ON credit_ledger_entries (user_id, reference_id);

CREATE TABLE IF NOT EXISTS ai_operations (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module_code TEXT NOT NULL DEFAULT 'ai_assistant',
  capability_code TEXT NOT NULL,
  provider_code TEXT,
  model_name TEXT,
  status TEXT NOT NULL DEFAULT 'locked',
  credits_estimated INTEGER NOT NULL DEFAULT 0,
  credits_debited INTEGER NOT NULL DEFAULT 0,
  credits_refunded INTEGER NOT NULL DEFAULT 0,
  wallet_split_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd_micros INTEGER NOT NULL DEFAULT 0,
  error_code TEXT,
  error_message TEXT,
  instance_id TEXT,
  locked_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  reconciled_at TIMESTAMPTZ,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT ai_operations_status_check CHECK (
    status IN ('locked', 'executing', 'succeeded', 'failed_certain', 'pending_reconciliation', 'refunded', 'reconciled')
  )
);

CREATE INDEX IF NOT EXISTS idx_ai_operations_user_created
  ON ai_operations (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_operations_status_expires
  ON ai_operations (status, expires_at);
CREATE INDEX IF NOT EXISTS idx_ai_operations_capability
  ON ai_operations (capability_code, created_at);

CREATE TABLE IF NOT EXISTS monetization_usage_counters (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  capability_code TEXT NOT NULL REFERENCES monetization_capabilities(code) ON DELETE CASCADE,
  period_type TEXT NOT NULL DEFAULT 'monthly',
  period_key TEXT NOT NULL,
  used_count INTEGER NOT NULL DEFAULT 0,
  limit_snapshot INTEGER,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT monetization_usage_counters_unique_key UNIQUE (user_id, capability_code, period_type, period_key),
  CONSTRAINT monetization_usage_counters_non_negative CHECK (used_count >= 0)
);

CREATE INDEX IF NOT EXISTS idx_monetization_usage_user_period
  ON monetization_usage_counters (user_id, period_type, period_key);
