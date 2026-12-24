import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { query } from '../../_lib/db.js';
import { hashIp, sha256 } from '../../_lib/crypto.js';
import { getServerPepper } from '../../_lib/env.js';
import { getClientIp, isNativeAppClient, parseJsonBody, sendJson } from '../../_lib/http.js';
import { checkRateLimit } from '../../_lib/rateLimit.js';
import { createSessionCookies } from '../../_lib/session.js';
import { recordSecurityEvent } from '../../_lib/audit.js';

const ExchangeSchema = z.object({
  code: z.string().min(32).max(256),
});

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }

  if (!isNativeAppClient(req)) {
    sendJson(res, 403, { ok: false, error: 'Endpoint exclusivo para la aplicación móvil.' });
    return;
  }

  try {
    const ipHash = hashIp(getClientIp(req), getServerPepper());
    const rate = await checkRateLimit(`native_oauth_exchange:${ipHash}`, 20, 300, 600);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      sendJson(res, 429, { ok: false, error: 'Demasiados intentos. Espera un momento.' });
      return;
    }

    const parsed = ExchangeSchema.safeParse(parseJsonBody(req));
    if (!parsed.success) {
      sendJson(res, 400, { ok: false, error: 'Código de intercambio inválido.' });
      return;
    }

    const tokenRes = await query<{ user_id: string }>(
      `UPDATE auth_tokens
       SET used_at = NOW()
       WHERE token_hash = $1
         AND type = 'native_oauth_exchange'
         AND used_at IS NULL
         AND expires_at > NOW()
       RETURNING user_id`,
      [sha256(parsed.data.code)]
    );

    if (tokenRes.rowCount === 0) {
      sendJson(res, 401, { ok: false, error: 'El código de autenticación expiró o ya fue usado.' });
      return;
    }

    const userId = tokenRes.rows[0].user_id;
    const userRes = await query<{ id: string }>(
      `SELECT id FROM users WHERE id = $1 AND status = 'active' AND deleted_at IS NULL`,
      [userId]
    );
    if (userRes.rowCount === 0) {
      sendJson(res, 403, { ok: false, error: 'La cuenta no está activa.' });
      return;
    }

    const { rawSessionToken } = await createSessionCookies(req, res, userId);
    await recordSecurityEvent(req, 'oauth_google_success', userId, { channel: 'capacitor_native_exchange' });
    sendJson(res, 200, { ok: true, nativeSessionToken: rawSessionToken });
  } catch (err) {
    console.error('[NATIVE OAUTH EXCHANGE ERROR]', err);
    sendJson(res, 500, { ok: false, error: 'Error interno al completar el inicio de sesión.' });
  }
}
