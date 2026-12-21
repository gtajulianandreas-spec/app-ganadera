import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { query, withTransaction, withUserTransaction } from '../../_lib/db.js';
import { canReadEntityType } from '../../_lib/rbac.js';
import { generateSecureToken, hashIp, sha256, verifyPassword } from '../../_lib/crypto.js';
import { getAppBaseUrl, getPrivacyPolicyVersion, getServerPepper } from '../../_lib/env.js';
import { getClientIp, getUserAgent, parseJsonBody, sendJson, verifyCsrfProtection } from '../../_lib/http.js';
import { checkRateLimit } from '../../_lib/rateLimit.js';
import { clearSessionCookies, getAuthenticatedSession } from '../../_lib/session.js';
import { sendTransactionalEmail } from '../../_lib/email.js';
import { recordSecurityEvent } from '../../_lib/audit.js';

const UpdateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  acceptedMarketing: z.boolean().optional(),
  newEmail: z.string().trim().email().max(254).optional(),
  currentPassword: z.string().optional(),
});

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    const session = await getAuthenticatedSession(req);
    if (!session) {
      sendJson(res, 401, { error: 'Sesión no válida.' });
      return;
    }

    if (req.method === 'GET') {
      const [userRes, identitiesRes, consentsRes, entitlementRes, scopedFarmData] = await Promise.all([
        query<{
          id: string;
          email: string | null;
          email_verified: boolean;
          full_name: string;
          role: string;
          created_at: string;
          last_login_at: string | null;
        }>(
          `SELECT id, email, email_verified, full_name, role, created_at, last_login_at
           FROM users
           WHERE id = $1 AND deleted_at IS NULL`,
          [session.userId]
        ),
        query<{ provider: string; email: string; email_verified: boolean; created_at: string }>(
          `SELECT provider, email, email_verified, created_at
           FROM user_identities
           WHERE user_id = $1`,
          [session.userId]
        ),
        query<{
          policy_version: string;
          accepted_privacy_policy: boolean;
          accepted_data_processing: boolean;
          accepted_marketing: boolean;
          consented_at: string;
        }>(
          `SELECT policy_version, accepted_privacy_policy, accepted_data_processing, accepted_marketing, consented_at
           FROM privacy_consents
           WHERE user_id = $1
           ORDER BY consented_at DESC`,
          [session.userId]
        ),
        query<{
          plan_id: string | null;
          provider: string;
          status: string;
          currency: string;
          is_lifetime: boolean;
          current_period_end: string | null;
        }>(
          `SELECT plan_id, provider, status, currency, is_lifetime, current_period_end
           FROM user_entitlements
           WHERE user_id = $1`,
          [session.userId]
        ).catch(() => ({ rows: [] })),
        withUserTransaction(session.userId, async (client) => {
          const [farmsRows, resRows] = await Promise.all([
            client.query<{ farm_id: string; role: string; created_at: string }>(
              `SELECT farm_id, role, created_at FROM farm_memberships WHERE user_id = $1 AND revoked_at IS NULL`,
              [session.userId]
            ),
            client.query<{
              farm_id: string;
              entity_type: string;
              entity_id: string;
              payload: Record<string, unknown>;
              deleted_at: Date | null;
              updated_at: Date;
              member_role: string;
            }>(
              `SELECT fe.farm_id, fe.entity_type, fe.entity_id, fe.payload, fe.deleted_at, fe.updated_at, fm.role AS member_role
               FROM farm_entities fe
               INNER JOIN farm_memberships fm
                 ON fm.farm_id = fe.farm_id
                AND fm.user_id = $1
                AND fm.revoked_at IS NULL
               ORDER BY fe.farm_id, fe.entity_type, fe.updated_at DESC
               LIMIT 5000`,
              [session.userId]
            ),
          ]);
          return {
            farmMemberships: farmsRows.rows,
            farmEntities: resRows.rows
              .filter(r => canReadEntityType(r.member_role, r.entity_type))
              .map(r => ({
                farmId: r.farm_id,
                entityType: r.entity_type,
                entityId: r.entity_id,
                deleted: r.deleted_at !== null,
                updatedAt: r.updated_at,
                payload: r.payload,
              })),
          };
        }).catch(() => ({ farmMemberships: [], farmEntities: [] })),
      ]);

      await recordSecurityEvent(req, 'account_data_exported', session.userId);
      sendJson(res, 200, {
        ok: true,
        exportedAt: new Date().toISOString(),
        account: userRes.rows[0] || null,
        identities: identitiesRes.rows,
        consents: consentsRes.rows,
        farmMemberships: scopedFarmData.farmMemberships,
        entitlement: entitlementRes.rows[0] || null,
        farmEntities: scopedFarmData.farmEntities,
      });
      return;
    }

    const csrf = verifyCsrfProtection(req, session.csrfTokenHash);
    if (!csrf.ok) {
      sendJson(res, 403, { error: 'Token CSRF inválido.' });
      return;
    }

    if (req.method === 'PATCH') {
      const parsed = UpdateProfileSchema.safeParse(parseJsonBody(req));
      if (!parsed.success) {
        sendJson(res, 400, { error: 'Datos de perfil inválidos.' });
        return;
      }

      const { fullName, acceptedMarketing, newEmail, currentPassword } = parsed.data;
      let emailChangeRequested = false;

      if (newEmail) {
        const normalized = newEmail.toLowerCase();
        if (session.email && normalized === session.email.toLowerCase()) {
          sendJson(res, 400, { error: 'El nuevo correo es igual a tu correo actual.' });
          return;
        }

        const rate = await checkRateLimit(`email_change:${session.userId}`, 3, 900, 1800);
        if (!rate.allowed) {
          sendJson(res, 429, { error: 'Demasiadas solicitudes de cambio de correo. Intenta más tarde.' });
          return;
        }

        // Re-authentication check if account has local password
        const pwIdentity = await query<{ password_hash: string | null }>(
          `SELECT password_hash FROM user_identities WHERE user_id = $1 AND provider = 'password'`,
          [session.userId]
        );
        const existingHash = pwIdentity.rows[0]?.password_hash;
        if (existingHash) {
          if (!currentPassword || !(await verifyPassword(existingHash, currentPassword))) {
            sendJson(res, 401, { error: 'Ingresa tu contraseña actual para autorizar el cambio de correo.' });
            return;
          }
        }

        const existingEmail = await query<{ id: string }>(
          `SELECT id FROM users WHERE LOWER(email) = $1 AND id <> $2 AND deleted_at IS NULL`,
          [normalized, session.userId]
        );
        if (existingEmail.rowCount && existingEmail.rowCount > 0) {
          sendJson(res, 409, { error: 'No se pudo procesar el cambio de correo. Usa otra dirección.' });
          return;
        }

        const rawToken = generateSecureToken(32);
        await withTransaction(async (client) => {
          await client.query(
            `UPDATE auth_tokens SET used_at = NOW() WHERE user_id = $1 AND type = 'email_change' AND used_at IS NULL`,
            [session.userId]
          );
          await client.query(
            `INSERT INTO auth_tokens (user_id, token_hash, type, target_email, expires_at)
             VALUES ($1, $2, 'email_change', $3, NOW() + interval '2 hours')`,
            [session.userId, sha256(rawToken), normalized]
          );
        });

        const confirmUrl = `${getAppBaseUrl()}/#verify_token=${encodeURIComponent(rawToken)}`;
        await sendTransactionalEmail({
          to: normalized,
          subject: 'Confirma tu nuevo correo en MUUMORIA',
          text: `Confirma el cambio de correo a ${normalized} ingresando a: ${confirmUrl}`,
          html: `<p>Confirma tu nueva dirección de correo electrónico en <strong>MUUMORIA</strong>:</p><p><a href="${confirmUrl}">Confirmar nuevo correo</a></p>`,
        });
        await recordSecurityEvent(req, 'email_change_requested', session.userId);
        emailChangeRequested = true;
      }

      if (fullName) {
        await query(`UPDATE users SET full_name = $2, updated_at = NOW() WHERE id = $1`, [session.userId, fullName]);
      }

      if (typeof acceptedMarketing === 'boolean') {
        await query(
          `INSERT INTO privacy_consents (
             user_id, policy_version, accepted_privacy_policy, accepted_data_processing, accepted_marketing, ip_hash, user_agent
           ) VALUES ($1, $2, TRUE, TRUE, $3, $4, $5)`,
          [
            session.userId,
            getPrivacyPolicyVersion(),
            acceptedMarketing,
            hashIp(getClientIp(req), getServerPepper()),
            getUserAgent(req),
          ]
        );
      }

      sendJson(res, 200, {
        ok: true,
        message: emailChangeRequested
          ? 'Perfil actualizado. Enviamos un enlace de verificación a tu nuevo correo.'
          : 'Perfil y preferencias actualizados.',
      });
      return;
    }

    if (req.method === 'DELETE') {
      const deleteBody = parseJsonBody<{ confirmText?: string; currentPassword?: string }>(req);
      if (deleteBody.confirmText !== 'ELIMINAR MI CUENTA') {
        sendJson(res, 400, { error: 'Debes confirmar escribiendo "ELIMINAR MI CUENTA".' });
        return;
      }

      const pwIdentity = await query<{ password_hash: string | null }>(
        `SELECT password_hash FROM user_identities WHERE user_id = $1 AND provider = 'password'`,
        [session.userId]
      );
      const existingHash = pwIdentity.rows[0]?.password_hash;
      if (existingHash) {
        if (!deleteBody.currentPassword || !(await verifyPassword(existingHash, deleteBody.currentPassword))) {
          sendJson(res, 401, { error: 'Ingresa tu contraseña actual para confirmar la eliminación.' });
          return;
        }
      }

      const anonymizedEmail = `deleted_${session.userId}@anon.muumoria.local`;
      await withTransaction(async (client) => {
        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [session.userId]);
        await client.query(`DELETE FROM sync_applied_events WHERE user_id = $1`, [session.userId]);
        await client.query(
          `DELETE FROM farm_entities fe
           WHERE fe.owner_user_id = $1
             AND NOT farm_has_other_active_member(fe.farm_id, $1)`,
          [session.userId]
        );
        await client.query(`DELETE FROM farm_invites WHERE created_by_user_id = $1`, [session.userId]);
        await client.query(`DELETE FROM user_entitlements WHERE user_id = $1`, [session.userId]);
        await client.query(`DELETE FROM user_mfa_recovery_codes WHERE user_id = $1`, [session.userId]);
        await client.query(`DELETE FROM mfa_challenges WHERE user_id = $1`, [session.userId]);
        await client.query(
          `UPDATE farm_entity_audit_logs SET actor_name = 'Usuario Eliminado' WHERE actor_user_id = $1`,
          [session.userId]
        );
        await client.query(
          `UPDATE privacy_consents SET user_agent = NULL WHERE user_id = $1`,
          [session.userId]
        );
        await client.query(`DELETE FROM farm_memberships WHERE user_id = $1`, [session.userId]);
        await client.query(`UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [
          session.userId,
        ]);
        await client.query(`DELETE FROM user_identities WHERE user_id = $1`, [session.userId]);
        await client.query(`DELETE FROM auth_tokens WHERE user_id = $1`, [session.userId]);
        await client.query(
          `UPDATE users
           SET email = $2,
               email_verified = FALSE,
               full_name = 'Usuario Eliminado',
               avatar_url = NULL,
               device_label = NULL,
               mfa_enabled = FALSE,
               mfa_secret_enc = NULL,
               status = 'deleted',
               deleted_at = NOW(),
               updated_at = NOW()
           WHERE id = $1`,
          [session.userId, anonymizedEmail]
        );
      });

      await recordSecurityEvent(req, 'account_deleted', session.userId);
      clearSessionCookies(res);
      sendJson(res, 200, {
        ok: true,
        message: 'Tu cuenta y datos personales han sido eliminados o anonimizados.',
      });
      return;
    }

    sendJson(res, 405, { error: 'Método no permitido.' });
  } catch (err) {
    console.error('[PROFILE ERROR]', err);
    sendJson(res, 500, { error: 'Error interno al procesar la cuenta.' });
  }
}
