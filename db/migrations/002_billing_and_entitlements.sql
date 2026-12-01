-- ============================================================================
-- Migration 002: Configurable Billing Catalog, User/Farm Entitlements,
-- Webhook Idempotency Log & Transactional Billing Audit Ledger
-- ============================================================================

-- 1. Global Billing & Promotional Configuration
CREATE TABLE IF NOT EXISTS billing_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  promo_active BOOLEAN NOT NULL DEFAULT TRUE,
  promo_ends_at TIMESTAMPTZ,
  enforce_read_only BOOLEAN NOT NULL DEFAULT FALSE,
  offline_grace_days INTEGER NOT NULL DEFAULT 7,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO billing_config (id, promo_active, promo_ends_at, enforce_read_only, offline_grace_days)
VALUES ('default', TRUE, NOW() + interval '90 days', FALSE, 7)
ON CONFLICT (id) DO NOTHING;

-- 2. Configurable Pricing Catalog (COP + USD minor units & Store SKU mapping)
CREATE TABLE IF NOT EXISTS billing_plans (
  plan_id TEXT PRIMARY KEY,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'annual', 'lifetime')),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  price_cop INTEGER NOT NULL CHECK (price_cop >= 0),
  price_usd_cents INTEGER NOT NULL CHECK (price_usd_cents >= 0),
  ai_monthly_limit INTEGER NOT NULL DEFAULT 60 CHECK (ai_monthly_limit >= 0),
  max_farms INTEGER NOT NULL DEFAULT 5,
  max_invited_members INTEGER NOT NULL DEFAULT 10,
  apple_product_id TEXT,
  google_product_id TEXT,
  wompi_reference_prefix TEXT,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO billing_plans (
  plan_id, billing_cycle, name, description, price_cop, price_usd_cents,
  ai_monthly_limit, max_farms, max_invited_members, apple_product_id, google_product_id,
  wompi_reference_prefix, features, active, sort_order
) VALUES
(
  'pro_monthly',
  'monthly',
  'Plan Mensual Ganadero',
  'Control completo de tu hato en la nube y offline, ideal para iniciar sin compromisos largos.',
  19900,
  599,
  60,
  3,
  5,
  'com.muumoria.app.pro.monthly',
  'muumoria_pro_monthly',
  'MM-MON',
  '["Sincronización multi-dispositivo en la nube","Gracia offline de 7 días en potrero","Hasta 3 fincas y 5 colaboradores invitados","60 consultas/mes al Asistente IA Ganadero","Respaldos Excel y exportación ilimitada"]'::jsonb,
  TRUE,
  1
),
(
  'pro_annual',
  'annual',
  'Plan Anual Hacienda',
  'Ahorra ~30% frente al pago mensual con mayor capacidad para tu equipo técnico.',
  169000,
  4999,
  90,
  10,
  15,
  'com.muumoria.app.pro.annual',
  'muumoria_pro_annual',
  'MM-ANN',
  '["Todo lo del Plan Mensual con 30% de ahorro","Hasta 10 fincas y 15 colaboradores (veterinario/mayordomo)","90 consultas/mes al Asistente IA Ganadero","Soporte prioritario y conciliación avanzada","Respaldos automáticos e historial completo"]'::jsonb,
  TRUE,
  2
),
(
  'pro_lifetime',
  'lifetime',
  'Plan Fundador Lifetime',
  'Pago único para asegurar acceso permanente a las funciones actuales de MUUMORIA.',
  449000,
  12999,
  60,
  10,
  20,
  'com.muumoria.app.pro.lifetime',
  'muumoria_pro_lifetime',
  'MM-LFT',
  '["Pago único sin renovaciones recurrentes","Acceso permanente a módulos ganaderos y sincronización","Hasta 10 fincas y 20 colaboradores invitados","60 consultas/mes al Asistente IA (límite justo gratuito)","Exportación y propiedad vitalicia de respaldos"]'::jsonb,
  TRUE,
  3
)
ON CONFLICT (plan_id) DO NOTHING;

-- 3. User-Owned Subscriptions & Entitlements (Inherited by Invited Farm Members)
CREATE TABLE IF NOT EXISTS user_entitlements (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT REFERENCES billing_plans(plan_id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'promo' CHECK (provider IN ('promo', 'wompi', 'apple_iap', 'google_play', 'manual')),
  status TEXT NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing', 'active', 'past_due', 'grace_period', 'canceled', 'expired', 'revoked')),
  currency TEXT NOT NULL DEFAULT 'COP' CHECK (currency IN ('COP', 'USD')),
  amount_minor INTEGER NOT NULL DEFAULT 0,
  is_lifetime BOOLEAN NOT NULL DEFAULT FALSE,
  ai_monthly_limit INTEGER NOT NULL DEFAULT 60,
  ai_queries_used INTEGER NOT NULL DEFAULT 0,
  ai_quota_reset_at TIMESTAMPTZ NOT NULL DEFAULT (date_trunc('month', NOW()) + interval '1 month'),
  current_period_end TIMESTAMPTZ,
  external_subscription_id TEXT,
  external_transaction_id TEXT,
  entitlement_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  catalog_version INTEGER NOT NULL DEFAULT 1,
  last_event_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_entitlements_provider_tx
  ON user_entitlements (provider, external_transaction_id)
  WHERE external_transaction_id IS NOT NULL;

-- 4. Webhook & Store Notification Idempotency Log
CREATE TABLE IF NOT EXISTS billing_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_event_id)
);

-- 5. Append-Only Transactional Billing & License Audit Ledger
CREATE TABLE IF NOT EXISTS billing_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  farm_id TEXT,
  event_type TEXT NOT NULL,
  provider TEXT,
  previous_status TEXT,
  next_status TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_billing_audit_user ON billing_audit_logs (user_id, created_at DESC);

INSERT INTO schema_migrations (version)
VALUES ('002_billing_and_entitlements')
ON CONFLICT (version) DO NOTHING;
