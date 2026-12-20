import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { query, withTransaction } from '../../_lib/db.js';
import { sha256, verifyPassword } from '../../_lib/crypto.js';
import { parseJsonBody, sendJson, verifyCsrfProtection } from '../../_lib/http.js';
import { checkRateLimit } from '../../_lib/rateLimit.js';
import {
  decryptMfaSecret,
  encryptMfaSecret,
  generateMfaSetup,
  generateRecoveryCodes,
  normalizeRecoveryCode,
  verifyTotpCode,
} from '../../_lib/mfa.js';
import { getAuthenticatedSession, revokeAllUserSessions } from '../../_lib/session.js';
import { recordSecurityEvent } from '../../_lib/audit.js';

const EnableMfaSchema = z.object({
  code: z.string().trim().min(6).max(16),
  currentPassword: z.string().optional(),
});

const DisableMfaSchema = z.object({
  code: z.string().trim().min(6).max(32),
  currentPassword: z.string().optional(),
});

async function requirePasswordIfSet(userId: string, currentPassword?: string): Promise<boolean> {
  const identityRes = await query<{ password_hash: string | null }>(
    `SELECT password_hash FROM user_identities WHERE user_id = $1 AND provider = 'password'`,
    [userId]
  );
  const existingHash = identityRes.rows[0]?.password_hash;
  if (!existingHash) return true;
  if (!currentPassword) return false;
  return verifyPassword(existingHash, currentPassword);
}

export async function handleMfaStatus(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }
  const session = await getAuthenticatedSession(req);
  if (!session) {
    sendJson(res, 401, { ok: false, error: 'Sesión no válida.' });
    return;
  }
  const countRes = await query<{ remaining: string }>(
    `SELECT COUNT(*)::text AS remaining
     FROM user_mfa_recovery_codes
     WHERE user_id = $1 AND used_at IS NULL`,
    [session.userId]
  );
  sendJson(res, 200, {
    ok: true,
    enabled: session.mfaEnabled,
    verified: session.mfaVerified,
    recoveryCodesRemaining: Number(countRes.rows[0]?.remaining || 0),
    adminMfaRequired: process.env.REQUIRE_ADMIN_MFA === 'true',
  });
}

export async function handleMfaSetup(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }
  const session = await getAuthenticatedSession(req);
  if (!session) {
    sendJson(res, 401, { ok: false, error: 'Sesión no válida.' });
    return;
  }
  const csrf = verifyCsrfProtection(req, session.csrfTokenHash);
  if (!csrf.ok) {
    sendJson(res, 403, { ok: false, error: 'Token CSRF inválido.' });
    return;
  }
  const rl = await checkRateLimit(`mfa_setup:${session.userId}`, 10, 900, 1800);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSeconds));
    sendJson(res, 429, { ok: false, error: 'Demasiados intentos. Espera unos minutos.' });
    return;
  }
  if (session.mfaEnabled) {
    sendJson(res, 400, { ok: false, error: 'La autenticación en dos pasos ya está activa.' });
    return;
  }

  const label = session.email || session.fullName || 'usuario';
  const { secretBase32, otpauthUri } = generateMfaSetup(label);
  const encrypted = encryptMfaSecret(secretBase32);

  await query(
    `UPDATE users SET mfa_secret_enc = $2, mfa_enabled = FALSE, updated_at = NOW() WHERE id = $1`,
    [session.userId, encrypted]
  );

  sendJson(res, 200, { ok: true, secretBase32, otpauthUri });
}

export async function handleMfaEnable(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }
  const session = await getAuthenticatedSession(req);
  if (!session) {
    sendJson(res, 401, { ok: false, error: 'Sesión no válida.' });
    return;
  }
  const csrf = verifyCsrfProtection(req, session.csrfTokenHash);
  if (!csrf.ok) {
    sendJson(res, 403, { ok: false, error: 'Token CSRF inválido.' });
    return;
  }
  const rl = await checkRateLimit(`mfa_enable:${session.userId}`, 8, 600, 900);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSeconds));
    sendJson(res, 429, { ok: false, error: 'Demasiados intentos. Espera unos minutos.' });
    return;
  }

  const parsed = EnableMfaSchema.safeParse(parseJsonBody(req));
  if (!parsed.success) {
    sendJson(res, 400, { ok: false, error: 'Ingresa un código de 6 dígitos válido.' });
    return;
  }

  const passwordOk = await requirePasswordIfSet(session.userId, parsed.data.currentPassword);
  if (!passwordOk) {
    sendJson(res, 401, { ok: false, error: 'Confirma tu contraseña actual para activar MFA.' });
    return;
  }

  const secretRes = await query<{ mfa_secret_enc: string | null }>(
    `SELECT mfa_secret_enc FROM users WHERE id = $1 AND deleted_at IS NULL`,
    [session.userId]
  );
  const enc = secretRes.rows[0]?.mfa_secret_enc;
  if (!enc) {
    sendJson(res, 400, { ok: false, error: 'Primero genera el código QR de configuración.' });
    return;
  }

  let secretBase32: string;
  try {
    secretBase32 = decryptMfaSecret(enc);
  } catch {
    sendJson(res, 500, { ok: false, error: 'No se pudo leer el secreto de configuración MFA.' });
    return;
  }

  if (!verifyTotpCode(secretBase32, parsed.data.code)) {
    sendJson(res, 401, { ok: false, error: 'El código de 6 dígitos no coincide. Revisa la hora de tu celular.' });
    return;
  }

  const recoveryCodes = generateRecoveryCodes(8);
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE users SET mfa_enabled = TRUE, mfa_enabled_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [session.userId]
    );
    await client.query(`DELETE FROM user_mfa_recovery_codes WHERE user_id = $1`, [session.userId]);
    for (const code of recoveryCodes) {
      await client.query(
        `INSERT INTO user_mfa_recovery_codes (user_id, code_hash) VALUES ($1, $2)`,
        [session.userId, sha256(normalizeRecoveryCode(code))]
      );
    }
    await client.query(`UPDATE user_sessions SET mfa_verified = TRUE WHERE id = $1`, [session.sessionId]);
  });

  await recordSecurityEvent(req, 'mfa_enabled', session.userId);
  sendJson(res, 200, {
    ok: true,
    recoveryCodes,
    message: 'Autenticación en dos pasos activada. Guarda tus códigos de recuperación en un lugar seguro.',
  });
}

export async function handleMfaDisable(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
    return;
  }
  const session = await getAuthenticatedSession(req);
  if (!session) {
    sendJson(res, 401, { ok: false, error: 'Sesión no válida.' });
    return;
  }
  const csrf = verifyCsrfProtection(req, session.csrfTokenHash);
  if (!csrf.ok) {
    sendJson(res, 403, { ok: false, error: 'Token CSRF inválido.' });
    return;
  }
  const rl = await checkRateLimit(`mfa_disable:${session.userId}`, 6, 900, 1800);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSeconds));
    sendJson(res, 429, { ok: false, error: 'Demasiados intentos. Espera unos minutos.' });
    return;
  }

  const parsed = DisableMfaSchema.safeParse(parseJsonBody(req));
  if (!parsed.success) {
    sendJson(res, 400, { ok: false, error: 'Ingresa tu código TOTP o un código de recuperación.' });
    return;
  }

  const passwordOk = await requirePasswordIfSet(session.userId, parsed.data.currentPassword);
  if (!passwordOk) {
    sendJson(res, 401, { ok: false, error: 'La contraseña actual es incorrecta.' });
    return;
  }

  const secretRes = await query<{ mfa_secret_enc: string | null }>(
    `SELECT mfa_secret_enc FROM users WHERE id = $1 AND mfa_enabled = TRUE AND deleted_at IS NULL`,
    [session.userId]
  );
  const enc = secretRes.rows[0]?.mfa_secret_enc;
  if (!enc) {
    sendJson(res, 400, { ok: false, error: 'MFA no está activa en esta cuenta.' });
    return;
  }

  let valid = verifyTotpCode(decryptMfaSecret(enc), parsed.data.code);
  if (!valid) {
    const normalized = normalizeRecoveryCode(parsed.data.code);
    if (normalized.length >= 6) {
      const recRes = await query<{ id: string }>(
        `UPDATE user_mfa_recovery_codes
         SET used_at = NOW()
         WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL
         RETURNING id`,
        [session.userId, sha256(normalized)]
      );
      valid = Boolean(recRes.rowCount && recRes.rowCount > 0);
    }
  }

  if (!valid) {
    sendJson(res, 401, { ok: false, error: 'Código de verificación inválido.' });
    return;
  }

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE users SET mfa_enabled = FALSE, mfa_secret_enc = NULL, mfa_enabled_at = NULL, updated_at = NOW() WHERE id = $1`,
      [session.userId]
    );
    await client.query(`DELETE FROM user_mfa_recovery_codes WHERE user_id = $1`, [session.userId]);
  });
  await revokeAllUserSessions(session.userId, session.sessionId);
  await recordSecurityEvent(req, 'mfa_disabled', session.userId);
  sendJson(res, 200, { ok: true, message: 'Autenticación en dos pasos desactivada.' });
}
