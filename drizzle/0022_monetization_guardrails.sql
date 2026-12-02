-- ============================================================================
-- SIMPLIFY — PHASE 5: GARDE-FOUS FINANCIERS, BUDGETS FOURNISSEURS & ALERTES
-- Migration 0022 (100% additive, idempotente, zéro altération des tables legacy)
-- ============================================================================

CREATE TABLE IF NOT EXISTS monetization_guardrail_policies (
  id SERIAL PRIMARY KEY,
  scope_type TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  daily_user_ops_limit INTEGER,
  daily_user_credits_limit INTEGER,
  max_concurrent_user_ops INTEGER,
  daily_provider_budget_usd_micros BIGINT,
  daily_provider_ops_limit INTEGER,
  alert_threshold_pct INTEGER NOT NULL DEFAULT 80,
  auto_suspend_on_budget BOOLEAN NOT NULL DEFAULT TRUE,
  auto_suspend_error_rate_pct INTEGER NOT NULL DEFAULT 60,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  suspended_reason TEXT,
  suspended_at TIMESTAMPTZ,
  auto_resume_at TIMESTAMPTZ,
  updated_by_email TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT monetization_guardrail_scope_type_check CHECK (
    scope_type IN ('global', 'plan', 'provider', 'capability')
  ),
  CONSTRAINT monetization_guardrail_scope_unique UNIQUE (scope_type, scope_key),
  CONSTRAINT monetization_guardrail_alert_pct_check CHECK (
    alert_threshold_pct >= 10 AND alert_threshold_pct <= 100
  ),
  CONSTRAINT monetization_guardrail_err_pct_check CHECK (
    auto_suspend_error_rate_pct >= 20 AND auto_suspend_error_rate_pct <= 100
  )
);

CREATE INDEX IF NOT EXISTS idx_guardrail_policies_scope
  ON monetization_guardrail_policies (scope_type, scope_key);

CREATE TABLE IF NOT EXISTS monetization_guardrail_alerts (
  id SERIAL PRIMARY KEY,
  severity TEXT NOT NULL DEFAULT 'warning',
  category TEXT NOT NULL,
  scope_type TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  dedupe_key TEXT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  acknowledged_by TEXT,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT monetization_alerts_severity_check CHECK (
    severity IN ('info', 'warning', 'critical')
  ),
  CONSTRAINT monetization_alerts_status_check CHECK (
    status IN ('open', 'acknowledged', 'resolved')
  )
);

CREATE INDEX IF NOT EXISTS idx_guardrail_alerts_status_created
  ON monetization_guardrail_alerts (status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_guardrail_alerts_dedupe_unique
  ON monetization_guardrail_alerts (dedupe_key)
  WHERE dedupe_key IS NOT NULL;
