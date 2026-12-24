import crypto from 'node:crypto';
import { z } from 'zod';
import { withTransaction } from './db.js';
import {
  recordBillingAuditTx,
  type EntitlementStatus,
} from './billing.js';
import { getRevenueCatConfig } from './env.js';

export type StoreProvider = 'google_play' | 'apple_iap' | 'promo';

export interface MappedStorePlan {
  planId: 'pro_monthly' | 'pro_annual' | 'pro_lifetime';
  isLifetime: boolean;
  aiMonthlyLimit: number;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): boolean {
  if (!value) return false;
  return UUID_REGEX.test(value.trim());
}

/**
 * Resolves a MUUMORIA internal plan from a Google Play or App Store SKU.
 * Strips Google Play Billing v5+ base-plan suffix (e.g. `muumoria_pro_annual:annual-base`).
 */
export function resolvePlanFromProductId(
  productId: string | null | undefined
): MappedStorePlan | null {
  if (!productId) return null;
  const baseId = productId.split(':')[0].trim().toLowerCase();
  if (
    baseId === 'muumoria_pro_monthly' ||
    baseId === 'com.muumoria.app.pro.monthly'
  ) {
    return { planId: 'pro_monthly', isLifetime: false, aiMonthlyLimit: 60 };
  }
  if (
    baseId === 'muumoria_pro_annual' ||
    baseId === 'com.muumoria.app.pro.annual'
  ) {
    return { planId: 'pro_annual', isLifetime: false, aiMonthlyLimit: 90 };
  }
  if (
    baseId === 'muumoria_pro_lifetime' ||
    baseId === 'com.muumoria.app.pro.lifetime'
  ) {
    return { planId: 'pro_lifetime', isLifetime: true, aiMonthlyLimit: 60 };
  }
  return null;
}

export function mapRevenueCatStoreToProvider(
  store: string | null | undefined
): StoreProvider {
  const normalized = (store || '').trim().toUpperCase();
  if (normalized === 'APP_STORE' || normalized === 'MAC_APP_STORE') {
    return 'apple_iap';
  }
  if (normalized === 'PROMOTIONAL') {
    return 'promo';
  }
  return 'google_play';
}

/**
 * Constant-time verification of the RevenueCat webhook Authorization header.
 * Supports either exact secret or `Bearer <secret>`.
 */
export function verifyWebhookAuthorization(
  authHeader: string | undefined,
  expectedSecret: string | undefined
): boolean {
  const expected = (expectedSecret || '').trim();
  const rawHeader = (authHeader || '').trim();
  if (!expected || !rawHeader) return false;

  const provided = rawHeader.replace(/^Bearer\s+/i, '').trim();
  if (!provided) return false;

  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  const providedDigest = crypto.createHash('sha256').update(provided).digest();
  return crypto.timingSafeEqual(expectedDigest, providedDigest);
}

export const RevenueCatWebhookEventSchema = z.object({
  id: z.string().min(1).max(256),
  type: z.string().min(1).max(64),
  app_user_id: z.string().min(1).max(256).optional(),
  product_id: z.string().max(256).nullable().optional(),
  store: z.string().max(64).nullable().optional(),
  expiration_at_ms: z.number().nullable().optional(),
  event_timestamp_ms: z.number().nullable().optional(),
  period_type: z.string().max(64).nullable().optional(),
  cancel_reason: z.string().max(128).nullable().optional(),
  currency: z.string().max(16).nullable().optional(),
  price_in_purchased_currency: z.number().nullable().optional(),
  transaction_id: z.string().max(256).nullable().optional(),
  original_transaction_id: z.string().max(256).nullable().optional(),
});

export const RevenueCatWebhookPayloadSchema = z.object({
  event: RevenueCatWebhookEventSchema,
});

export type RevenueCatWebhookEvent = z.infer<typeof RevenueCatWebhookEventSchema>;

export type MappedWebhookOutcome =
  | { kind: 'test' }
  | { kind: 'ignored'; reason: string }
  | {
      kind: 'upsert';
      userId: string;
      planId: MappedStorePlan['planId'];
      provider: StoreProvider;
      status: EntitlementStatus;
      currency: 'COP' | 'USD';
      amountMinor: number;
      isLifetime: boolean;
      aiMonthlyLimit: number;
      currentPeriodEnd: Date | null;
      externalSubscriptionId: string | null;
      externalTransactionId: string | null;
      eventTimestamp: Date;
      isRevocation: boolean;
    };

export function mapRevenueCatWebhookEvent(
  event: RevenueCatWebhookEvent
): MappedWebhookOutcome {
  const type = event.type.trim().toUpperCase();
  if (type === 'TEST') {
    return { kind: 'test' };
  }

  const supportedMutationTypes = new Set([
    'INITIAL_PURCHASE',
    'RENEWAL',
    'NON_RENEWING_PURCHASE',
    'UNCANCELLATION',
    'PRODUCT_CHANGE',
    'BILLING_ISSUE',
    'CANCELLATION',
    'EXPIRATION',
  ]);
  if (!supportedMutationTypes.has(type)) {
    return { kind: 'ignored', reason: type };
  }

  if (!isUuid(event.app_user_id)) {
    return { kind: 'ignored', reason: 'non_uuid_app_user_id' };
  }

  const plan = resolvePlanFromProductId(event.product_id);
  if (!plan) {
    return { kind: 'ignored', reason: 'unknown_product_id' };
  }

  const eventTimestamp = event.event_timestamp_ms
    ? new Date(event.event_timestamp_ms)
    : new Date();
  const provider = mapRevenueCatStoreToProvider(event.store);
  const currency: 'COP' | 'USD' =
    (event.currency || '').trim().toUpperCase() === 'COP' ? 'COP' : 'USD';
  const amountMinor =
    typeof event.price_in_purchased_currency === 'number' &&
    Number.isFinite(event.price_in_purchased_currency) &&
    event.price_in_purchased_currency >= 0
      ? Math.round(event.price_in_purchased_currency * 100)
      : 0;

  let status: EntitlementStatus = 'active';
  let isLifetime = plan.isLifetime;
  let currentPeriodEnd: Date | null =
    event.expiration_at_ms && event.expiration_at_ms > 0
      ? new Date(event.expiration_at_ms)
      : null;
  let isRevocation = false;

  if (
    type === 'INITIAL_PURCHASE' ||
    type === 'RENEWAL' ||
    type === 'NON_RENEWING_PURCHASE' ||
    type === 'UNCANCELLATION' ||
    type === 'PRODUCT_CHANGE'
  ) {
    status =
      (event.period_type || '').trim().toUpperCase() === 'TRIAL'
        ? 'trialing'
        : 'active';
    isLifetime =
      plan.isLifetime ||
      (type === 'NON_RENEWING_PURCHASE' && plan.planId === 'pro_lifetime');
    if (isLifetime) {
      currentPeriodEnd = null;
    }
  } else if (type === 'BILLING_ISSUE') {
    status = 'grace_period';
  } else if (type === 'CANCELLATION') {
    const reason = (event.cancel_reason || '').trim().toUpperCase();
    if (reason === 'CUSTOMER_SUPPORT') {
      status = 'revoked';
      isLifetime = false;
      currentPeriodEnd = eventTimestamp;
      isRevocation = true;
    } else {
      // Voluntary cancellation of auto-renew keeps access until expiration_at_ms
      status = 'canceled';
      isLifetime = false;
    }
  } else if (type === 'EXPIRATION') {
    status = 'expired';
    isLifetime = false;
    currentPeriodEnd = currentPeriodEnd || eventTimestamp;
  }

  return {
    kind: 'upsert',
    userId: event.app_user_id!.trim(),
    planId: plan.planId,
    provider,
    status,
    currency,
    amountMinor,
    isLifetime,
    aiMonthlyLimit: plan.aiMonthlyLimit,
    currentPeriodEnd,
    externalSubscriptionId: event.original_transaction_id || null,
    externalTransactionId: event.transaction_id || null,
    eventTimestamp,
    isRevocation,
  };
}

export async function applyRevenueCatWebhookEvent(rawBody: unknown): Promise<{
  ok: boolean;
  duplicate?: boolean;
  ignored?: string;
  eventType?: string;
  status?: EntitlementStatus;
  invalidPayload?: boolean;
}> {
  const parsed = RevenueCatWebhookPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { ok: false, invalidPayload: true };
  }

  const event = parsed.data.event;
  const mapped = mapRevenueCatWebhookEvent(event);

  if (mapped.kind === 'test') {
    return { ok: true, eventType: 'TEST' };
  }

  if (mapped.kind === 'ignored') {
    return { ok: true, ignored: mapped.reason, eventType: event.type };
  }

  const providerLabel = `revenuecat_${mapped.provider}`;

  return withTransaction(async (client) => {
    const dedup = await client.query<{ id: string }>(
      `INSERT INTO billing_webhook_events (provider, provider_event_id, event_type, payload_summary)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (provider, provider_event_id) DO NOTHING
       RETURNING id`,
      [
        providerLabel,
        event.id,
        event.type,
        JSON.stringify({
          userId: mapped.userId,
          planId: mapped.planId,
          status: mapped.status,
          store: event.store || null,
        }),
      ]
    );

    if (!dedup.rowCount) {
      return { ok: true, duplicate: true, eventType: event.type };
    }

    const userRes = await client.query<{ id: string }>(
      `SELECT id FROM users WHERE id = $1 LIMIT 1`,
      [mapped.userId]
    );
    if (!userRes.rowCount) {
      return { ok: true, ignored: 'user_not_found', eventType: event.type };
    }

    const existingRes = await client.query<{
      status: EntitlementStatus;
      is_lifetime: boolean;
      last_event_at: Date;
    }>(
      `SELECT status, is_lifetime, last_event_at
       FROM user_entitlements
       WHERE user_id = $1
       FOR UPDATE`,
      [mapped.userId]
    );
    const existing = existingRes.rows[0] || null;

    if (existing) {
      // Never let an older webhook overwrite newer state unless revocation or lifetime grant
      if (
        !mapped.isRevocation &&
        !mapped.isLifetime &&
        new Date(existing.last_event_at) > mapped.eventTimestamp
      ) {
        await recordBillingAuditTx(client, {
          userId: mapped.userId,
          eventType: 'revenuecat_stale_ignored',
          provider: mapped.provider,
          previousStatus: existing.status,
          nextStatus: existing.status,
          metadata: {
            eventId: event.id,
            incomingType: event.type,
            incomingAt: mapped.eventTimestamp.toISOString(),
          },
        });
        return { ok: true, ignored: 'stale_event', eventType: event.type };
      }

      // Protect active lifetime licenses from stale recurring subscription expirations
      if (existing.is_lifetime && !mapped.isRevocation && !mapped.isLifetime) {
        await recordBillingAuditTx(client, {
          userId: mapped.userId,
          eventType: 'revenuecat_lifetime_preserved',
          provider: mapped.provider,
          previousStatus: existing.status,
          nextStatus: existing.status,
          metadata: {
            eventId: event.id,
            incomingType: event.type,
          },
        });
        return { ok: true, ignored: 'lifetime_preserved', eventType: event.type };
      }
    }

    await client.query(
      `INSERT INTO user_entitlements (
         user_id, plan_id, provider, status, currency, amount_minor, is_lifetime,
         ai_monthly_limit, current_period_end, external_subscription_id,
         external_transaction_id, entitlement_snapshot, last_event_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7,
         $8, $9, $10,
         $11, $12::jsonb, $13, NOW()
       )
       ON CONFLICT (user_id) DO UPDATE SET
         plan_id = EXCLUDED.plan_id,
         provider = EXCLUDED.provider,
         status = EXCLUDED.status,
         currency = EXCLUDED.currency,
         amount_minor = EXCLUDED.amount_minor,
         is_lifetime = EXCLUDED.is_lifetime,
         ai_monthly_limit = EXCLUDED.ai_monthly_limit,
         current_period_end = EXCLUDED.current_period_end,
         external_subscription_id = COALESCE(EXCLUDED.external_subscription_id, user_entitlements.external_subscription_id),
         external_transaction_id = COALESCE(EXCLUDED.external_transaction_id, user_entitlements.external_transaction_id),
         entitlement_snapshot = EXCLUDED.entitlement_snapshot,
         last_event_at = EXCLUDED.last_event_at,
         updated_at = NOW()`,
      [
        mapped.userId,
        mapped.planId,
        mapped.provider,
        mapped.status,
        mapped.currency,
        mapped.amountMinor,
        mapped.isLifetime,
        mapped.aiMonthlyLimit,
        mapped.currentPeriodEnd ? mapped.currentPeriodEnd.toISOString() : null,
        mapped.externalSubscriptionId,
        mapped.externalTransactionId,
        JSON.stringify({
          source: 'revenuecat_webhook',
          eventId: event.id,
          eventType: event.type,
          productId: event.product_id || null,
          store: event.store || null,
        }),
        mapped.eventTimestamp.toISOString(),
      ]
    );

    await recordBillingAuditTx(client, {
      userId: mapped.userId,
      eventType: `revenuecat_${event.type.trim().toLowerCase()}`,
      provider: mapped.provider,
      previousStatus: existing?.status ?? null,
      nextStatus: mapped.status,
      metadata: {
        eventId: event.id,
        planId: mapped.planId,
        isLifetime: mapped.isLifetime,
        currentPeriodEnd: mapped.currentPeriodEnd?.toISOString() ?? null,
      },
    });

    return { ok: true, eventType: event.type, status: mapped.status };
  });
}

export interface ParsedSubscriberEntitlement {
  hasEntitlement: boolean;
  isActive: boolean;
  planId: MappedStorePlan['planId'] | null;
  provider: StoreProvider;
  status: EntitlementStatus;
  isLifetime: boolean;
  aiMonthlyLimit: number;
  currentPeriodEnd: Date | null;
  externalTransactionId: string | null;
  snapshot: Record<string, unknown>;
}

export function parseRevenueCatSubscriberResponse(
  json: unknown,
  now: Date = new Date()
): ParsedSubscriberEntitlement {
  const subscriber = (json as { subscriber?: Record<string, unknown> } | null)?.subscriber;
  const entitlements = (subscriber?.entitlements || {}) as Record<
    string,
    {
      product_identifier?: string;
      expires_date?: string | null;
      purchase_date?: string | null;
    }
  >;
  const subscriptions = (subscriber?.subscriptions || {}) as Record<
    string,
    {
      store?: string;
      expires_date?: string | null;
      billing_issues_detected_at?: string | null;
      unsubscribe_detected_at?: string | null;
      period_type?: string | null;
      store_transaction_id?: string | null;
    }
  >;
  const nonSubscriptions = (subscriber?.non_subscriptions || {}) as Record<
    string,
    Array<{
      store?: string;
      store_transaction_id?: string | null;
      purchase_date?: string | null;
    }>
  >;

  const entKey = entitlements.pro ? 'pro' : Object.keys(entitlements)[0];
  const ent = entKey ? entitlements[entKey] : null;
  const plan = ent ? resolvePlanFromProductId(ent.product_identifier) : null;

  if (!ent || !plan) {
    return {
      hasEntitlement: false,
      isActive: false,
      planId: null,
      provider: 'google_play',
      status: 'expired',
      isLifetime: false,
      aiMonthlyLimit: 60,
      currentPeriodEnd: null,
      externalTransactionId: null,
      snapshot: { source: 'revenuecat_rest_sync', found: false },
    };
  }

  const productId = ent.product_identifier || '';
  const sub = subscriptions[productId];
  const nonSubList = nonSubscriptions[productId];
  const latestNonSub =
    Array.isArray(nonSubList) && nonSubList.length > 0
      ? nonSubList[nonSubList.length - 1]
      : null;

  const provider = mapRevenueCatStoreToProvider(sub?.store || latestNonSub?.store);
  const rawExpires = ent.expires_date ?? sub?.expires_date ?? null;
  const currentPeriodEnd = rawExpires ? new Date(rawExpires) : null;
  const isLifetime = plan.isLifetime && !currentPeriodEnd;
  const periodValid = !currentPeriodEnd || currentPeriodEnd > now;

  let status: EntitlementStatus = 'active';
  if (isLifetime) {
    status = 'active';
  } else if (!periodValid) {
    status = 'expired';
  } else if (sub?.billing_issues_detected_at) {
    status = 'grace_period';
  } else if (sub?.unsubscribe_detected_at) {
    status = 'canceled';
  } else if ((sub?.period_type || '').trim().toUpperCase() === 'TRIAL') {
    status = 'trialing';
  }

  return {
    hasEntitlement: true,
    isActive: isLifetime || periodValid,
    planId: plan.planId,
    provider,
    status,
    isLifetime,
    aiMonthlyLimit: plan.aiMonthlyLimit,
    currentPeriodEnd: isLifetime ? null : currentPeriodEnd,
    externalTransactionId:
      sub?.store_transaction_id || latestNonSub?.store_transaction_id || null,
    snapshot: {
      source: 'revenuecat_rest_sync',
      entitlementKey: entKey,
      productId,
      store: sub?.store || latestNonSub?.store || null,
      syncedAt: now.toISOString(),
    },
  };
}

export class RevenueCatConfigError extends Error {
  constructor() {
    super('REVENUECAT_NOT_CONFIGURED');
    this.name = 'RevenueCatConfigError';
  }
}

/**
 * Fetches authoritative subscriber state directly from RevenueCat REST API v1
 * using the authenticated server-side user ID (never trusts client claims).
 */
export async function syncRevenueCatSubscriberForUser(userId: string): Promise<{
  synced: boolean;
  hasActiveEntitlement: boolean;
  status: EntitlementStatus | null;
}> {
  const { secretApiKey } = getRevenueCatConfig();
  if (!secretApiKey) {
    throw new RevenueCatConfigError();
  }

  const response = await fetch(
    `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${secretApiKey}`,
        Accept: 'application/json',
      },
    }
  );

  if (response.status === 404) {
    return { synced: true, hasActiveEntitlement: false, status: null };
  }
  if (!response.ok) {
    throw new Error(`RevenueCat REST API error: HTTP ${response.status}`);
  }

  const json = await response.json();
  const parsed = parseRevenueCatSubscriberResponse(json);

  await withTransaction(async (client) => {
    const existingRes = await client.query<{
      status: EntitlementStatus;
      provider: string;
      is_lifetime: boolean;
    }>(
      `SELECT status, provider, is_lifetime
       FROM user_entitlements
       WHERE user_id = $1
       FOR UPDATE`,
      [userId]
    );
    const existing = existingRes.rows[0] || null;

    if (parsed.hasEntitlement && parsed.planId) {
      if (existing?.is_lifetime && !parsed.isLifetime && !parsed.isActive) {
        return;
      }

      await client.query(
        `INSERT INTO user_entitlements (
           user_id, plan_id, provider, status, is_lifetime, ai_monthly_limit,
           current_period_end, external_transaction_id, entitlement_snapshot,
           last_event_at, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9::jsonb,
           NOW(), NOW()
         )
         ON CONFLICT (user_id) DO UPDATE SET
           plan_id = EXCLUDED.plan_id,
           provider = EXCLUDED.provider,
           status = EXCLUDED.status,
           is_lifetime = EXCLUDED.is_lifetime,
           ai_monthly_limit = EXCLUDED.ai_monthly_limit,
           current_period_end = EXCLUDED.current_period_end,
           external_transaction_id = COALESCE(EXCLUDED.external_transaction_id, user_entitlements.external_transaction_id),
           entitlement_snapshot = EXCLUDED.entitlement_snapshot,
           last_event_at = NOW(),
           updated_at = NOW()`,
        [
          userId,
          parsed.planId,
          parsed.provider,
          parsed.status,
          parsed.isLifetime,
          parsed.aiMonthlyLimit,
          parsed.currentPeriodEnd ? parsed.currentPeriodEnd.toISOString() : null,
          parsed.externalTransactionId,
          JSON.stringify(parsed.snapshot),
        ]
      );

      await recordBillingAuditTx(client, {
        userId,
        eventType: 'revenuecat_manual_sync',
        provider: parsed.provider,
        previousStatus: existing?.status ?? null,
        nextStatus: parsed.status,
        metadata: {
          planId: parsed.planId,
          isLifetime: parsed.isLifetime,
          hasActiveEntitlement: parsed.isActive,
        },
      });
    } else if (
      existing &&
      !existing.is_lifetime &&
      (existing.provider === 'google_play' || existing.provider === 'apple_iap')
    ) {
      await client.query(
        `UPDATE user_entitlements
         SET status = 'expired', updated_at = NOW()
         WHERE user_id = $1`,
        [userId]
      );
      await recordBillingAuditTx(client, {
        userId,
        eventType: 'revenuecat_manual_sync_expired',
        provider: existing.provider,
        previousStatus: existing.status,
        nextStatus: 'expired',
        metadata: {},
      });
    }
  });

  return {
    synced: true,
    hasActiveEntitlement: parsed.isActive,
    status: parsed.hasEntitlement ? parsed.status : null,
  };
}
