import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { SignJWT, jwtVerify } from 'jose';
import { query, withTransaction } from './db.js';
import { getServerPepper } from './env.js';

export type BillingCycle = 'monthly' | 'annual' | 'lifetime';
export type EntitlementStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'grace_period'
  | 'canceled'
  | 'expired'
  | 'revoked';

export interface BillingPlanDTO {
  planId: string;
  billingCycle: BillingCycle;
  name: string;
  description: string;
  priceCop: number;
  priceUsdCents: number;
  aiMonthlyLimit: number;
  maxFarms: number;
  maxInvitedMembers: number;
  appleProductId: string | null;
  googleProductId: string | null;
  features: string[];
  active: boolean;
  sortOrder: number;
}

export interface BillingConfigDTO {
  promoActive: boolean;
  promoEndsAt: string | null;
  enforceReadOnly: boolean;
  offlineGraceDays: number;
}

export interface EffectiveEntitlementDTO {
  userId: string;
  farmId: string | null;
  planId: string | null;
  provider: 'promo' | 'wompi' | 'apple_iap' | 'google_play' | 'manual';
  status: EntitlementStatus;
  currency: 'COP' | 'USD';
  isLifetime: boolean;
  promoActive: boolean;
  promoEndsAt: string | null;
  enforceReadOnly: boolean;
  writeAllowed: boolean;
  isReadOnly: boolean;
  inheritedFromOwner: boolean;
  farmOwnerName: string | null;
  aiMonthlyLimit: number;
  aiQueriesUsed: number;
  aiRemaining: number;
  aiQuotaResetAt: string;
  currentPeriodEnd: string | null;
  offlineGraceDays: number;
  graceEndsAt: string;
  issuedAt: string;
}

const DEFAULT_CONFIG: BillingConfigDTO = {
  promoActive: true,
  promoEndsAt: new Date(Date.now() + 90 * 86400_000).toISOString(),
  enforceReadOnly: false,
  offlineGraceDays: 7,
};

const DEFAULT_PLANS: BillingPlanDTO[] = [
  {
    planId: 'pro_monthly',
    billingCycle: 'monthly',
    name: 'Plan Mensual Ganadero',
    description: 'Control completo de tu hato en la nube y offline, ideal para iniciar sin compromisos largos.',
    priceCop: 15000,
    priceUsdCents: 350,
    aiMonthlyLimit: 60,
    maxFarms: 3,
    maxInvitedMembers: 5,
    appleProductId: 'com.muumoria.app.pro.monthly',
    googleProductId: 'muumoria_pro_monthly',
    features: [
      'Sincronización multi-dispositivo en la nube',
      'Gracia offline de 7 días en potrero',
      'Hasta 3 fincas y 5 colaboradores invitados',
      '60 consultas/mes al Asistente IA Ganadero',
      'Respaldos Excel y exportación ilimitada',
    ],
    active: true,
    sortOrder: 1,
  },
  {
    planId: 'pro_annual',
    billingCycle: 'annual',
    name: 'Plan Anual Hacienda',
    description: 'Ahorra ~29% frente al pago mensual con mayor capacidad para tu equipo técnico.',
    priceCop: 129000,
    priceUsdCents: 3000,
    aiMonthlyLimit: 90,
    maxFarms: 10,
    maxInvitedMembers: 15,
    appleProductId: 'com.muumoria.app.pro.annual',
    googleProductId: 'muumoria_pro_annual',
    features: [
      'Todo lo del Plan Mensual con 30% de ahorro',
      'Hasta 10 fincas y 15 colaboradores (veterinario/mayordomo)',
      '90 consultas/mes al Asistente IA Ganadero',
      'Soporte prioritario y conciliación avanzada',
      'Respaldos automáticos e historial completo',
    ],
    active: true,
    sortOrder: 2,
  },
  {
    planId: 'pro_lifetime',
    billingCycle: 'lifetime',
    name: 'Plan Fundador Lifetime',
    description: 'Pago único para asegurar acceso permanente a las funciones actuales de MUUMORIA.',
    priceCop: 389000,
    priceUsdCents: 9000,
    aiMonthlyLimit: 60,
    maxFarms: 10,
    maxInvitedMembers: 20,
    appleProductId: 'com.muumoria.app.pro.lifetime',
    googleProductId: 'muumoria_pro_lifetime',
    features: [
      'Pago único sin renovaciones recurrentes',
      'Acceso permanente a módulos ganaderos y sincronización',
      'Hasta 10 fincas y 20 colaboradores invitados',
      '60 consultas/mes al Asistente IA (límite justo gratuito)',
      'Exportación y propiedad vitalicia de respaldos',
    ],
    active: true,
    sortOrder: 3,
  },
];

function getLeaseSigningSecret(): Uint8Array {
  const raw =
    process.env.ENTITLEMENT_SIGNING_SECRET ||
    `${getServerPepper()}:muumoria_entitlement_lease_v1`;
  return crypto.createHash('sha256').update(raw).digest();
}

export async function signEntitlementLease(entitlement: EffectiveEntitlementDTO): Promise<string> {
  const ttlSeconds = Math.max(1, entitlement.offlineGraceDays) * 86400;
  return new SignJWT({
    farmId: entitlement.farmId,
    planId: entitlement.planId,
    provider: entitlement.provider,
    status: entitlement.status,
    isLifetime: entitlement.isLifetime,
    promoActive: entitlement.promoActive,
    promoEndsAt: entitlement.promoEndsAt,
    enforceReadOnly: entitlement.enforceReadOnly,
    writeAllowed: entitlement.writeAllowed,
    isReadOnly: entitlement.isReadOnly,
    inheritedFromOwner: entitlement.inheritedFromOwner,
    farmOwnerName: entitlement.farmOwnerName,
    aiMonthlyLimit: entitlement.aiMonthlyLimit,
    aiRemaining: entitlement.aiRemaining,
    offlineGraceDays: entitlement.offlineGraceDays,
    graceEndsAt: entitlement.graceEndsAt,
    issuedAt: entitlement.issuedAt,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(entitlement.userId)
    .setIssuer('muumoria')
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(getLeaseSigningSecret());
}

export async function verifyEntitlementLease(token: string) {
  return jwtVerify(token, getLeaseSigningSecret(), { issuer: 'muumoria' });
}

export async function recordBillingAuditTx(
  client: PoolClient,
  params: {
    userId: string | null;
    farmId?: string | null;
    eventType: string;
    provider?: string | null;
    previousStatus?: string | null;
    nextStatus?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await client.query(
    `INSERT INTO billing_audit_logs (user_id, farm_id, event_type, provider, previous_status, next_status, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      params.userId,
      params.farmId ?? null,
      params.eventType,
      params.provider ?? null,
      params.previousStatus ?? null,
      params.nextStatus ?? null,
      JSON.stringify(params.metadata || {}),
    ]
  );
}

export async function getBillingCatalog(): Promise<{
  config: BillingConfigDTO;
  plans: BillingPlanDTO[];
}> {
  try {
    const [cfgRes, plansRes] = await Promise.all([
      query<{
        promo_active: boolean;
        promo_ends_at: Date | null;
        enforce_read_only: boolean;
        offline_grace_days: number;
      }>(
        `SELECT promo_active, promo_ends_at, enforce_read_only, offline_grace_days
         FROM billing_config
         WHERE id = 'default'`
      ),
      query<{
        plan_id: string;
        billing_cycle: BillingCycle;
        name: string;
        description: string;
        price_cop: number;
        price_usd_cents: number;
        ai_monthly_limit: number;
        max_farms: number;
        max_invited_members: number;
        apple_product_id: string | null;
        google_product_id: string | null;
        features: string[];
        active: boolean;
        sort_order: number;
      }>(
        `SELECT plan_id, billing_cycle, name, description, price_cop, price_usd_cents,
                ai_monthly_limit, max_farms, max_invited_members, apple_product_id,
                google_product_id, features, active, sort_order
         FROM billing_plans
         ORDER BY sort_order ASC`
      ),
    ]);

    const cfgRow = cfgRes.rows[0];
    const config: BillingConfigDTO = cfgRow
      ? {
          promoActive: cfgRow.promo_active,
          promoEndsAt: cfgRow.promo_ends_at ? new Date(cfgRow.promo_ends_at).toISOString() : null,
          enforceReadOnly: cfgRow.enforce_read_only,
          offlineGraceDays: Math.max(1, Number(cfgRow.offline_grace_days || 7)),
        }
      : DEFAULT_CONFIG;

    const plans: BillingPlanDTO[] =
      plansRes.rows.length > 0
        ? plansRes.rows.map((p) => ({
            planId: p.plan_id,
            billingCycle: p.billing_cycle,
            name: p.name,
            description: p.description,
            priceCop: Number(p.price_cop),
            priceUsdCents: Number(p.price_usd_cents),
            aiMonthlyLimit: Number(p.ai_monthly_limit),
            maxFarms: Number(p.max_farms),
            maxInvitedMembers: Number(p.max_invited_members),
            appleProductId: p.apple_product_id,
            googleProductId: p.google_product_id,
            features: Array.isArray(p.features) ? p.features : [],
            active: Boolean(p.active),
            sortOrder: Number(p.sort_order),
          }))
        : DEFAULT_PLANS;

    return { config, plans };
  } catch {
    return { config: DEFAULT_CONFIG, plans: DEFAULT_PLANS };
  }
}

export async function isActiveFarmMember(userId: string, farmId: string): Promise<boolean> {
  if (!userId || !farmId) return false;
  try {
    const res = await query<{ role: string }>(
      `SELECT role
       FROM farm_memberships
       WHERE farm_id = $1 AND user_id = $2 AND revoked_at IS NULL
       LIMIT 1`,
      [farmId, userId]
    );
    return Boolean(res.rowCount && res.rowCount > 0);
  } catch {
    return false;
  }
}

export async function resolveEffectiveEntitlement(
  userId: string,
  farmId?: string | null
): Promise<{ entitlement: EffectiveEntitlementDTO; leaseToken: string }> {
  const now = new Date();
  const nowIso = now.toISOString();

  let config = DEFAULT_CONFIG;
  try {
    const catalog = await getBillingCatalog();
    config = catalog.config;
  } catch {
    config = DEFAULT_CONFIG;
  }

  const promoNotExpired =
    config.promoActive && (!config.promoEndsAt || new Date(config.promoEndsAt) > now);

  let effectiveFarmId: string | null = null;
  let billingUserId = userId;
  let inheritedFromOwner = false;
  let farmOwnerName: string | null = null;

  if (farmId) {
    const isMember = await isActiveFarmMember(userId, farmId);
    if (isMember) {
      effectiveFarmId = farmId;
      try {
        const ownerRes = await query<{ user_id: string; full_name: string }>(
          `SELECT fm.user_id, u.full_name
           FROM farm_memberships fm
           INNER JOIN users u ON u.id = fm.user_id
           WHERE fm.farm_id = $1
             AND fm.revoked_at IS NULL
             AND fm.role IN ('owner', 'admin')
           ORDER BY CASE WHEN fm.role = 'owner' THEN 0 ELSE 1 END, fm.created_at ASC
           LIMIT 1`,
          [farmId]
        );
        const owner = ownerRes.rows[0];
        if (owner && owner.user_id !== userId) {
          billingUserId = owner.user_id;
          inheritedFromOwner = true;
          farmOwnerName = owner.full_name;
        }
      } catch {
        // Fallback to self user if farm owner lookup unavailable
      }
    }
  }

  let row: {
    plan_id: string | null;
    provider: EffectiveEntitlementDTO['provider'];
    status: EntitlementStatus;
    currency: 'COP' | 'USD';
    is_lifetime: boolean;
    ai_monthly_limit: number;
    ai_queries_used: number;
    ai_quota_reset_at: Date;
    current_period_end: Date | null;
  } | null = null;

  try {
    const entRes = await query<{
      plan_id: string | null;
      provider: EffectiveEntitlementDTO['provider'];
      status: EntitlementStatus;
      currency: 'COP' | 'USD';
      is_lifetime: boolean;
      ai_monthly_limit: number;
      ai_queries_used: number;
      ai_quota_reset_at: Date;
      current_period_end: Date | null;
    }>(
      `SELECT plan_id, provider, status, currency, is_lifetime, ai_monthly_limit,
              ai_queries_used, ai_quota_reset_at, current_period_end
       FROM user_entitlements
       WHERE user_id = $1`,
      [billingUserId]
    );
    row = entRes.rows[0] || null;
  } catch {
    row = null;
  }

  const periodValid = !row?.current_period_end || new Date(row.current_period_end) > now;
  const hasPaidEntitlement =
    Boolean(row) &&
    (row!.is_lifetime ||
      (['active', 'trialing', 'grace_period'].includes(row!.status) && periodValid));

  const writeAllowed = promoNotExpired || !config.enforceReadOnly || hasPaidEntitlement;
  const status: EntitlementStatus = hasPaidEntitlement
    ? row!.status
    : promoNotExpired
    ? 'trialing'
    : 'expired';

  const aiMonthlyLimit = row?.ai_monthly_limit ?? 60;
  const quotaResetPast = row ? new Date(row.ai_quota_reset_at) <= now : false;
  const aiQueriesUsed = quotaResetPast ? 0 : (row?.ai_queries_used ?? 0);
  const aiRemaining = Math.max(0, aiMonthlyLimit - aiQueriesUsed);
  const aiQuotaResetAt =
    row && !quotaResetPast
      ? new Date(row.ai_quota_reset_at).toISOString()
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();

  const graceEndsAt = new Date(
    now.getTime() + config.offlineGraceDays * 86400_000
  ).toISOString();

  const entitlement: EffectiveEntitlementDTO = {
    userId,
    farmId: effectiveFarmId,
    planId: row?.plan_id ?? (promoNotExpired ? 'promo_free' : null),
    provider: row?.provider ?? 'promo',
    status,
    currency: row?.currency ?? 'COP',
    isLifetime: Boolean(row?.is_lifetime),
    promoActive: promoNotExpired,
    promoEndsAt: config.promoEndsAt,
    enforceReadOnly: config.enforceReadOnly,
    writeAllowed,
    isReadOnly: !writeAllowed,
    inheritedFromOwner,
    farmOwnerName,
    aiMonthlyLimit,
    aiQueriesUsed,
    aiRemaining,
    aiQuotaResetAt,
    currentPeriodEnd: row?.current_period_end ? new Date(row.current_period_end).toISOString() : null,
    offlineGraceDays: config.offlineGraceDays,
    graceEndsAt,
    issuedAt: nowIso,
  };

  const leaseToken = await signEntitlementLease(entitlement);
  return { entitlement, leaseToken };
}

export async function checkAndConsumeAiQuota(userId: string): Promise<{
  allowed: boolean;
  limit: number;
  used: number;
  resetAt: string;
  dbError?: boolean;
}> {
  try {
    return await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO user_entitlements (user_id, plan_id, provider, status, ai_monthly_limit)
         VALUES ($1, NULL, 'promo', 'trialing', 60)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId]
      );

      const currentRes = await client.query<{
        ai_monthly_limit: number;
        ai_queries_used: number;
        ai_quota_reset_at: Date;
      }>(
        `SELECT ai_monthly_limit, ai_queries_used, ai_quota_reset_at
         FROM user_entitlements
         WHERE user_id = $1
         FOR UPDATE`,
        [userId]
      );

      const current = currentRes.rows[0];
      if (!current) {
        return { allowed: true, limit: 60, used: 1, resetAt: new Date().toISOString() };
      }

      const now = new Date();
      const resetNeeded = new Date(current.ai_quota_reset_at) <= now;
      const effectiveUsed = resetNeeded ? 0 : Number(current.ai_queries_used);
      const limit = Number(current.ai_monthly_limit);

      if (effectiveUsed >= limit) {
        return {
          allowed: false,
          limit,
          used: effectiveUsed,
          resetAt: new Date(current.ai_quota_reset_at).toISOString(),
        };
      }

      const nextRes = await client.query<{
        ai_queries_used: number;
        ai_quota_reset_at: Date;
      }>(
        `UPDATE user_entitlements
         SET ai_queries_used = $2,
             ai_quota_reset_at = CASE
               WHEN ai_quota_reset_at <= NOW() THEN date_trunc('month', NOW()) + interval '1 month'
               ELSE ai_quota_reset_at
             END,
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING ai_queries_used, ai_quota_reset_at`,
        [userId, effectiveUsed + 1]
      );

      const updated = nextRes.rows[0];
      return {
        allowed: true,
        limit,
        used: Number(updated?.ai_queries_used ?? effectiveUsed + 1),
        resetAt: new Date(updated?.ai_quota_reset_at ?? current.ai_quota_reset_at).toISOString(),
      };
    });
  } catch (err) {
    console.error('[AI QUOTA FAIL-CLOSED]', err);
    return { allowed: false, limit: 60, used: 60, resetAt: new Date().toISOString(), dbError: true };
  }
}
