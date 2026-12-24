import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { query, withTransaction } from '../../_lib/db.js';
import { hashIp, sha256 } from '../../_lib/crypto.js';
import { getServerPepper, isVerifiedSuperAdmin } from '../../_lib/env.js';
import { getClientIp, isNativeAppClient, parseJsonBody, sendJson, verifyCsrfProtection } from '../../_lib/http.js';
import { decryptMfaSecret, normalizeRecoveryCode, verifyTotpCode } from '../../_lib/mfa.js';
import { checkRateLimit } from '../../_lib/rateLimit.js';
import { createSessionCookies } from '../../_lib/session.js';
import { recordSecurityEvent } from '../../_lib/audit.js';

const MfaChallengeSchema = z.object({
  mfaToken: z.string().min(20).max(256),
  code: z.string().trim().min(6).max(32),
});

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }

  try {
    const csrf = verifyCsrfProtection(req);
    if (!csrf.ok) {
      sendJson(res, 403, { ok: false, error: 'Solicitud rechazada por política de seguridad.' });
      return;
    }

    const ipHash = hashIp(getClientIp(req), getServerPepper());
    const rl = await checkRateLimit(`mfa_challenge:${ipHash}`, 15, 300, 900);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      sendJson(res, 429, { ok: false, error: 'Demasiados intentos MFA. Espera unos minutos.' });
      return;
    }

    const parsed = MfaChallengeSchema.safeParse(parseJsonBody(req));
    if (!parsed.success) {
      sendJson(res, 400, { ok: false, error: 'Datos de verificación inválidos.' });
      return;
    }

    const challengeId = sha256(parsed.data.mfaToken);
    const outcome = await withTransaction(async (client) => {
      const chRes = await client.query<{
        id: string;
        user_id: string;
        attempts: number;
        expires_at: Date;
        used_at: Date | null;
        email: string | null;
        email_verified: boolean;
        full_name: string;
        avatar_url: string | null;
        role: string;
        status: string;
        mfa_enabled: boolean;
        mfa_secret_enc: string | null;
      }>(
        `SELECT c.id, c.user_id, c.attempts, c.expires_at, c.used_at,
                u.email, u.email_verified, u.full_name, u.avatar_url, u.role, u.status,
                u.mfa_enabled, u.mfa_secret_enc
         FROM mfa_challenges c
         INNER JOIN users u ON u.id = c.user_id
         WHERE c.id = $1 AND u.deleted_at IS NULL
         FOR UPDATE`,
        [challengeId]
      );

      const row = chRes.rows[0];
      if (!row || row.used_at || new Date(row.expires_at) <= new Date() || row.status !== 'active') {
        return { ok: false as const, status: 401, error: 'El reto de verificación expiró. Inicia sesión de nuevo.' };
      }
      if (row.attempts >= 5) {
        return { ok: false as const, status: 429, error: 'Se agotaron los intentos para este inicio de sesión.' };
      }
      if (!row.mfa_enabled || !row.mfa_secret_enc) {
        return { ok: false as const, status: 400, error: 'MFA no está activa en esta cuenta.' };
      }

      let valid = verifyTotpCode(decryptMfaSecret(row.mfa_secret_enc), parsed.data.code);
      if (!valid) {
        const normalized = normalizeRecoveryCode(parsed.data.code);
        if (normalized.length >= 6) {
          const recRes = await client.query<{ id: string }>(
            `UPDATE user_mfa_recovery_codes
             SET used_at = NOW()
             WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL
             RETURNING id`,
            [row.user_id, sha256(normalized)]
          );
          valid = Boolean(recRes.rowCount && recRes.rowCount > 0);
        }
      }

      if (!valid) {
        await client.query(`UPDATE mfa_challenges SET attempts = attempts + 1 WHERE id = $1`, [row.id]);
        return { ok: false as const, status: 401, error: 'Código incorrecto.', userId: row.user_id };
      }

      await client.query(`UPDATE mfa_challenges SET used_at = NOW() WHERE id = $1`, [row.id]);
      await client.query(
        `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [row.user_id]
      );

      return {
        ok: true as const,
        user: {
          id: row.user_id,
          email: row.email,
          emailVerified: row.email_verified,
          fullName: row.full_name,
          avatarUrl: row.avatar_url,
          role: row.role,
          mfaEnabled: true,
          mfaVerified: true,
          isAdmin: isVerifiedSuperAdmin(row.email, row.email_verified),
        },
      };
    });

    if (!outcome.ok) {
      await recordSecurityEvent(req, 'mfa_challenge_failed', outcome.userId || null);
      sendJson(res, outcome.status, { ok: false, error: outcome.error });
      return;
    }

    const { rawSessionToken } = await createSessionCookies(req, res, outcome.user.id, { mfaVerified: true });
    await recordSecurityEvent(req, 'login_success', outcome.user.id, { method: 'password_mfa' });
    sendJson(res, 200, {
      ok: true,
      ...(isNativeAppClient(req) ? { nativeSessionToken: rawSessionToken } : {}),
      user: outcome.user,
    });
  } catch (err) {
    console.error('[MFA CHALLENGE ERROR]', err);
    sendJson(res, 500, { ok: false, error: 'Error interno al verificar MFA.' });
  }
}

void query;
