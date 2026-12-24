import { describe, expect, it } from 'vitest';
import {
  mapRevenueCatWebhookEvent,
  parseRevenueCatSubscriberResponse,
  resolvePlanFromProductId,
  verifyWebhookAuthorization,
} from '../_lib/revenuecat.js';

const USER_UUID = '11111111-2222-4333-8444-555555555555';

describe('Android Phase 4 — RevenueCat & Google Play Billing', () => {
  it('maps Google Play, Play v5 base-plan suffixes, and App Store SKUs identically on backend and frontend', () => {
    expect(resolvePlanFromProductId('muumoria_pro_monthly')).toEqual({
      planId: 'pro_monthly',
      isLifetime: false,
      aiMonthlyLimit: 60,
    });
    expect(resolvePlanFromProductId('muumoria_pro_annual:annual-base')).toEqual({
      planId: 'pro_annual',
      isLifetime: false,
      aiMonthlyLimit: 90,
    });
    expect(resolvePlanFromProductId('muumoria_pro_lifetime')).toEqual({
      planId: 'pro_lifetime',
      isLifetime: true,
      aiMonthlyLimit: 60,
    });
    expect(resolvePlanFromProductId('com.muumoria.app.pro.annual')).toMatchObject({
      planId: 'pro_annual',
    });
    expect(resolvePlanFromProductId('unknown_sku')).toBeNull();
  });

  it('verifies RevenueCat webhook authorization in constant time with or without Bearer prefix', () => {
    expect(verifyWebhookAuthorization('super-secret-123', 'super-secret-123')).toBe(true);
    expect(verifyWebhookAuthorization('Bearer super-secret-123', 'super-secret-123')).toBe(true);
    expect(verifyWebhookAuthorization('bearer super-secret-123', 'super-secret-123')).toBe(true);
    expect(verifyWebhookAuthorization('wrong-secret', 'super-secret-123')).toBe(false);
    expect(verifyWebhookAuthorization('short', 'super-secret-123')).toBe(false);
    expect(verifyWebhookAuthorization('', 'super-secret-123')).toBe(false);
    expect(verifyWebhookAuthorization('Bearer anything', '')).toBe(false);
  });

  it('maps INITIAL_PURCHASE, TRIAL, BILLING_ISSUE, voluntary CANCELLATION, refund, EXPIRATION, and TEST events', () => {
    const nowMs = Date.UTC(2026, 11, 24, 18, 0, 0);
    const expMs = Date.UTC(2027, 0, 24, 18, 0, 0);

    expect(mapRevenueCatWebhookEvent({ id: 'evt_t', type: 'TEST' })).toEqual({ kind: 'test' });

    const initial = mapRevenueCatWebhookEvent({
      id: 'evt_1',
      type: 'INITIAL_PURCHASE',
      app_user_id: USER_UUID,
      product_id: 'muumoria_pro_monthly:monthly-base',
      store: 'PLAY_STORE',
      period_type: 'NORMAL',
      currency: 'COP',
      price_in_purchased_currency: 15000,
      expiration_at_ms: expMs,
      event_timestamp_ms: nowMs,
      transaction_id: 'GPA.1234',
    });
    expect(initial.kind).toBe('upsert');
    if (initial.kind === 'upsert') {
      expect(initial.planId).toBe('pro_monthly');
      expect(initial.provider).toBe('google_play');
      expect(initial.status).toBe('active');
      expect(initial.currency).toBe('COP');
      expect(initial.amountMinor).toBe(1500000);
      expect(initial.isLifetime).toBe(false);
      expect(initial.currentPeriodEnd?.getTime()).toBe(expMs);
    }

    const trial = mapRevenueCatWebhookEvent({
      id: 'evt_2',
      type: 'INITIAL_PURCHASE',
      app_user_id: USER_UUID,
      product_id: 'muumoria_pro_annual',
      store: 'PLAY_STORE',
      period_type: 'TRIAL',
      expiration_at_ms: expMs,
      event_timestamp_ms: nowMs,
    });
    expect(trial.kind === 'upsert' && trial.status).toBe('trialing');

    const billingIssue = mapRevenueCatWebhookEvent({
      id: 'evt_3',
      type: 'BILLING_ISSUE',
      app_user_id: USER_UUID,
      product_id: 'muumoria_pro_monthly',
      store: 'PLAY_STORE',
      expiration_at_ms: expMs,
      event_timestamp_ms: nowMs,
    });
    expect(billingIssue.kind === 'upsert' && billingIssue.status).toBe('grace_period');

    // Voluntary cancellation preserves expiration so user keeps paid access until period ends
    const voluntaryCancel = mapRevenueCatWebhookEvent({
      id: 'evt_4',
      type: 'CANCELLATION',
      app_user_id: USER_UUID,
      product_id: 'muumoria_pro_annual',
      store: 'PLAY_STORE',
      cancel_reason: 'UNSUBSCRIBE',
      expiration_at_ms: expMs,
      event_timestamp_ms: nowMs,
    });
    expect(voluntaryCancel.kind).toBe('upsert');
    if (voluntaryCancel.kind === 'upsert') {
      expect(voluntaryCancel.status).toBe('canceled');
      expect(voluntaryCancel.isRevocation).toBe(false);
      expect(voluntaryCancel.currentPeriodEnd?.getTime()).toBe(expMs);
    }

    // Refund / support revocation strips lifetime immediately
    const refund = mapRevenueCatWebhookEvent({
      id: 'evt_5',
      type: 'CANCELLATION',
      app_user_id: USER_UUID,
      product_id: 'muumoria_pro_lifetime',
      store: 'PLAY_STORE',
      cancel_reason: 'CUSTOMER_SUPPORT',
      event_timestamp_ms: nowMs,
    });
    expect(refund.kind).toBe('upsert');
    if (refund.kind === 'upsert') {
      expect(refund.status).toBe('revoked');
      expect(refund.isLifetime).toBe(false);
      expect(refund.isRevocation).toBe(true);
    }

    const expired = mapRevenueCatWebhookEvent({
      id: 'evt_6',
      type: 'EXPIRATION',
      app_user_id: USER_UUID,
      product_id: 'muumoria_pro_monthly',
      store: 'PLAY_STORE',
      expiration_at_ms: nowMs,
      event_timestamp_ms: nowMs,
    });
    expect(expired.kind === 'upsert' && expired.status).toBe('expired');
  });

  it('parses RevenueCat REST v1 subscriber responses for active, lifetime, and empty states', () => {
    const now = new Date('2026-12-24T18:00:00.000Z');

    const empty = parseRevenueCatSubscriberResponse({ subscriber: { entitlements: {} } }, now);
    expect(empty.hasEntitlement).toBe(false);
    expect(empty.isActive).toBe(false);

    const activeAnnual = parseRevenueCatSubscriberResponse(
      {
        subscriber: {
          entitlements: {
            pro: {
              product_identifier: 'muumoria_pro_annual:annual-base',
              expires_date: '2027-12-24T18:00:00.000Z',
            },
          },
          subscriptions: {
            'muumoria_pro_annual:annual-base': {
              store: 'PLAY_STORE',
              expires_date: '2027-12-24T18:00:00.000Z',
              unsubscribe_detected_at: '2027-01-01T00:00:00.000Z',
              store_transaction_id: 'GPA.9999',
            },
          },
        },
      },
      now
    );
    expect(activeAnnual.hasEntitlement).toBe(true);
    expect(activeAnnual.isActive).toBe(true);
    expect(activeAnnual.planId).toBe('pro_annual');
    expect(activeAnnual.provider).toBe('google_play');
    expect(activeAnnual.status).toBe('canceled');
    expect(activeAnnual.externalTransactionId).toBe('GPA.9999');

    const lifetime = parseRevenueCatSubscriberResponse(
      {
        subscriber: {
          entitlements: {
            pro: {
              product_identifier: 'muumoria_pro_lifetime',
              expires_date: null,
            },
          },
          non_subscriptions: {
            muumoria_pro_lifetime: [
              {
                store: 'PLAY_STORE',
                store_transaction_id: 'GPA.LIFE.1',
              },
            ],
          },
        },
      },
      now
    );
    expect(lifetime.hasEntitlement).toBe(true);
    expect(lifetime.isActive).toBe(true);
    expect(lifetime.isLifetime).toBe(true);
    expect(lifetime.planId).toBe('pro_lifetime');
    expect(lifetime.status).toBe('active');
  });
});
