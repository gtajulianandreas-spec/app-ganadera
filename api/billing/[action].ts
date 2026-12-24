import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { withTransaction } from '../_lib/db.js';
import {
  getBillingCatalog,
  isActiveFarmMember,
  recordBillingAuditTx,
  resolveEffectiveEntitlement,
} from '../_lib/billing.js';
import { getRevenueCatConfig, isSuperAdminEmail } from '../_lib/env.js';
import {
  applyRevenueCatWebhookEvent,
  RevenueCatConfigError,
  syncRevenueCatSubscriberForUser,
  verifyWebhookAuthorization,
} from '../_lib/revenuecat.js';
import {
  applyCorsHeaders,
  isNativeAppClient,
  parseJsonBody,
  sendJson,
  verifyCsrfProtection,
} from '../_lib/http.js';
import { getAuthenticatedSession } from '../_lib/session.js';
import { recordSecurityEvent } from '../_lib/audit.js';
import { logError } from '../_lib/logger.js';

const AdminUpdateCatalogSchema = z.object({
  promoActive: z.boolean().optional(),
  promoEndsAt: z.string().nullable().optional(),
  enforceReadOnly: z.boolean().optional(),
  offlineGraceDays: z.number().int().min(1).max(60).optional(),
  plans: z
    .array(
      z.object({
        planId: z.string().min(1).max(64),
        priceCop: z.number().int().min(0).max(50000000).optional(),
        priceUsdCents: z.number().int().min(0).max(500000).optional(),
        aiMonthlyLimit: z.number().int().min(0).max(1000).optional(),
        active: z.boolean().optional(),
      })
    )
    .optional(),
});

const CheckoutIntentSchema = z.object({
  planId: z.string().min(1).max(64),
  currency: z.enum(['COP', 'USD']),
  channel: z.enum(['web', 'native_ios', 'native_android']).default('web'),
});

function resolveAction(req: VercelRequest): string {
  const q = req.query.action;
  if (Array.isArray(q) && q.length > 0) return q[0];
  if (typeof q === 'string' && q.length > 0) return q;
  const pathname = (req.url || '').split('?')[0];
  return pathname.replace(/^\/api\/billing\/?/, '').replace(/\/$/, '');
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyCorsHeaders(req, res)) return;
  try {
    const action = resolveAction(req);

    if (action === 'catalog' && req.method === 'GET') {
      const catalog = await getBillingCatalog();
      const rawCountry = req.headers['x-vercel-ip-country'] || req.headers['cf-ipcountry'];
      const countryCode =
        typeof rawCountry === 'string' && rawCountry.trim().length === 2
          ? rawCountry.trim().toUpperCase()
          : null;
      const recommendedCurrency = countryCode === 'CO' ? 'COP' : countryCode ? 'USD' : null;
      const isNative = isNativeAppClient(req);
      sendJson(res, 200, {
        ok: true,
        countryCode,
        recommendedCurrency,
        gateway: isNative
          ? {
              primaryWebProvider: 'google_play',
              supportedCurrencies: ['COP', 'USD'],
              supportedRailsCop: [],
            }
          : {
              primaryWebProvider: 'wompi',
              supportedCurrencies: ['COP', 'USD'],
              supportedRailsCop: ['PSE', 'Nequi', 'Bancolombia', 'Tarjeta'],
            },
        ...catalog,
      });
      return;
    }

    if (action === 'entitlements' && req.method === 'GET') {
      const session = await getAuthenticatedSession(req);
      if (!session) {
        sendJson(res, 401, { ok: false, error: 'Autenticación requerida.' });
        return;
      }
      const rawFarmId = Array.isArray(req.query.farmId) ? req.query.farmId[0] : req.query.farmId;
      const scopedFarmId = typeof rawFarmId === 'string' && rawFarmId.trim() ? rawFarmId.trim() : null;
      if (scopedFarmId && !(await isActiveFarmMember(session.userId, scopedFarmId))) {
        sendJson(res, 403, { ok: false, error: 'No perteneces a esta finca.' });
        return;
      }
      const resolved = await resolveEffectiveEntitlement(session.userId, scopedFarmId);
      sendJson(res, 200, { ok: true, ...resolved });
      return;
    }

    if (action === 'admin-catalog' && req.method === 'POST') {
      const session = await getAuthenticatedSession(req);
      if (!session) {
        sendJson(res, 401, { ok: false, error: 'Autenticación requerida.' });
        return;
      }
      if (!isSuperAdminEmail(session.email) || !session.emailVerified) {
        await recordSecurityEvent(req, 'admin_access_denied', session.userId, {
          attemptedAction: 'billing_admin_catalog',
        });
        sendJson(res, 403, { ok: false, error: 'Acceso restringido al administrador.' });
        return;
      }
      const csrf = verifyCsrfProtection(req, session.csrfTokenHash);
      if (!csrf.ok) {
        sendJson(res, 403, { ok: false, error: 'Token CSRF inválido.' });
        return;
      }

      const parsed = AdminUpdateCatalogSchema.safeParse(parseJsonBody(req));
      if (!parsed.success) {
        sendJson(res, 400, { ok: false, error: 'Parámetros de catálogo inválidos.' });
        return;
      }

      const payload = parsed.data;
      await withTransaction(async (client) => {
        if (
          typeof payload.promoActive === 'boolean' ||
          payload.promoEndsAt !== undefined ||
          typeof payload.enforceReadOnly === 'boolean' ||
          typeof payload.offlineGraceDays === 'number'
        ) {
          await client.query(
            `UPDATE billing_config
             SET promo_active = COALESCE($1, promo_active),
                 promo_ends_at = CASE WHEN $2::boolean THEN $3::timestamptz ELSE promo_ends_at END,
                 enforce_read_only = COALESCE($4, enforce_read_only),
                 offline_grace_days = COALESCE($5, offline_grace_days),
                 updated_at = NOW()
             WHERE id = 'default'`,
            [
              payload.promoActive ?? null,
              payload.promoEndsAt !== undefined,
              payload.promoEndsAt ?? null,
              payload.enforceReadOnly ?? null,
              payload.offlineGraceDays ?? null,
            ]
          );
        }

        if (payload.plans && payload.plans.length > 0) {
          for (const plan of payload.plans) {
            await client.query(
              `UPDATE billing_plans
               SET price_cop = COALESCE($2, price_cop),
                   price_usd_cents = COALESCE($3, price_usd_cents),
                   ai_monthly_limit = COALESCE($4, ai_monthly_limit),
                   active = COALESCE($5, active),
                   updated_at = NOW()
               WHERE plan_id = $1`,
              [
                plan.planId,
                plan.priceCop ?? null,
                plan.priceUsdCents ?? null,
                plan.aiMonthlyLimit ?? null,
                plan.active ?? null,
              ]
            );
          }
        }

        await recordBillingAuditTx(client, {
          userId: session.userId,
          eventType: 'catalog_updated',
          provider: 'manual',
          metadata: {
            promoActive: payload.promoActive,
            enforceReadOnly: payload.enforceReadOnly,
            updatedPlans: payload.plans?.map((p) => p.planId) || [],
          },
        });
      });

      const updated = await getBillingCatalog();
      sendJson(res, 200, { ok: true, ...updated });
      return;
    }

    if (action === 'checkout-intent' && req.method === 'POST') {
      const session = await getAuthenticatedSession(req);
      if (!session) {
        sendJson(res, 401, { ok: false, error: 'Inicia sesión para gestionar o activar tu plan.' });
        return;
      }
      const csrf = verifyCsrfProtection(req, session.csrfTokenHash);
      if (!csrf.ok) {
        sendJson(res, 403, { ok: false, error: 'Token CSRF inválido.' });
        return;
      }

      const parsed = CheckoutIntentSchema.safeParse(parseJsonBody(req));
      if (!parsed.success) {
        sendJson(res, 400, { ok: false, error: 'Plan o moneda inválida.' });
        return;
      }

      const { entitlement } = await resolveEffectiveEntitlement(session.userId);
      if (entitlement.isLifetime) {
        sendJson(res, 409, {
          ok: false,
          code: 'ALREADY_LIFETIME',
          error: 'Tu cuenta ya cuenta con el Plan Fundador Lifetime activo.',
        });
        return;
      }

      if (parsed.data.channel !== 'web') {
        sendJson(res, 400, {
          ok: false,
          code: 'USE_NATIVE_STORE_BILLING',
          error: 'En Android las suscripciones se gestionan directamente mediante Google Play.',
        });
        return;
      }

      const { config, plans } = await getBillingCatalog();
      const targetPlan = plans.find((p) => p.planId === parsed.data.planId && p.active);
      if (!targetPlan) {
        sendJson(res, 404, { ok: false, error: 'El plan seleccionado no está disponible.' });
        return;
      }

      const wompiPublicKey = process.env.WOMPI_PUBLIC_KEY;
      sendJson(res, 200, {
        ok: true,
        phase: config.promoActive ? 'promo_active' : wompiPublicKey ? 'wompi_ready' : 'phase2_pending',
        provider: 'wompi',
        currency: parsed.data.currency,
        amountMinor:
          parsed.data.currency === 'COP' ? targetPlan.priceCop * 100 : targetPlan.priceUsdCents,
        plan: targetPlan,
        message: config.promoActive
          ? 'Actualmente disfrutas del acceso promocional gratuito completo. No necesitas pagar todavía.'
          : wompiPublicKey
          ? 'Checkout con Wompi listo para confirmación.'
          : 'La pasarela de pago Wompi (Fase 2) se activará antes de finalizar el acceso gratuito.',
      });
      return;
    }

    if (action === 'revenuecat-webhook' && req.method === 'POST') {
      const { webhookAuthSecret } = getRevenueCatConfig();
      if (!webhookAuthSecret) {
        sendJson(res, 503, { ok: false, error: 'Webhook de RevenueCat no configurado.' });
        return;
      }
      const authHeader =
        typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
      if (!verifyWebhookAuthorization(authHeader, webhookAuthSecret)) {
        sendJson(res, 401, { ok: false, error: 'Autorización inválida.' });
        return;
      }

      const result = await applyRevenueCatWebhookEvent(parseJsonBody(req));
      if (!result.ok && result.invalidPayload) {
        sendJson(res, 400, { ok: false, error: 'Payload de webhook inválido.' });
        return;
      }
      sendJson(res, 200, result);
      return;
    }

    if (action === 'revenuecat-sync' && req.method === 'POST') {
      const session = await getAuthenticatedSession(req);
      if (!session) {
        sendJson(res, 401, { ok: false, error: 'Autenticación requerida.' });
        return;
      }
      const csrf = verifyCsrfProtection(req, session.csrfTokenHash);
      if (!csrf.ok) {
        sendJson(res, 403, { ok: false, error: 'Token CSRF inválido.' });
        return;
      }

      try {
        const syncResult = await syncRevenueCatSubscriberForUser(session.userId);
        const resolved = await resolveEffectiveEntitlement(session.userId);
        sendJson(res, 200, {
          ok: true,
          synced: syncResult.synced,
          hasActiveEntitlement: syncResult.hasActiveEntitlement,
          ...resolved,
        });
        return;
      } catch (err) {
        if (err instanceof RevenueCatConfigError) {
          sendJson(res, 503, {
            ok: false,
            code: 'REVENUECAT_NOT_CONFIGURED',
            error:
              'La validación de compras de Google Play aún no está configurada en el servidor.',
          });
          return;
        }
        throw err;
      }
    }

    sendJson(res, 404, { ok: false, error: 'Billing endpoint not found.' });
  } catch (err) {
    logError('billing_error', err);
    sendJson(res, 500, { ok: false, error: 'Error interno en el módulo de licencias.' });
  }
}
