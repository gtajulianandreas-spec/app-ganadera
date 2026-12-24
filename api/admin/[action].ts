import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { query } from '../_lib/db.js';
import { isVerifiedSuperAdmin } from '../_lib/env.js';
import { getAuthenticatedSession } from '../_lib/session.js';
import { applyCorsHeaders, parseJsonBody, sendJson, verifyCsrfProtection } from '../_lib/http.js';
import { checkRateLimit } from '../_lib/rateLimit.js';
import { recordSecurityEvent } from '../_lib/audit.js';
import { logError } from '../_lib/logger.js';

const AdminActionSchema = z.object({
  userId: z.string().uuid(),
  operation: z.enum(['revoke_sessions', 'suspend', 'activate', 'verify_email']),
});

function resolveAction(req: VercelRequest): string {
  const q = req.query.action;
  if (Array.isArray(q) && q.length > 0) return q[0];
  if (typeof q === 'string' && q.length > 0) return q;
  const pathname = (req.url || '').split('?')[0];
  return pathname.replace(/^\/api\/admin\/?/, '').replace(/\/$/, '');
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyCorsHeaders(req, res)) return;
  try {
    const auth = await getAuthenticatedSession(req);
    if (!auth) {
      sendJson(res, 401, { ok: false, error: 'Autenticación requerida.' });
      return;
    }

    if (!isVerifiedSuperAdmin(auth.email, auth.emailVerified)) {
      await recordSecurityEvent(req, 'admin_access_denied', auth.userId, {
        attemptedAction: resolveAction(req),
      });
      sendJson(res, 403, { ok: false, error: 'Acceso restringido al administrador.' });
      return;
    }

    if ((auth.mfaEnabled || process.env.REQUIRE_ADMIN_MFA === 'true') && !auth.mfaVerified) {
      sendJson(res, 403, {
        ok: false,
        code: 'MFA_REQUIRED_FOR_ADMIN',
        error: 'El panel de administración requiere autenticación en dos pasos (MFA) activa y verificada.',
      });
      return;
    }

    const action = resolveAction(req);

    if (action === 'overview' && req.method === 'GET') {
      const [statsRes, usersRes, auditRes] = await Promise.all([
        query<{
          total_users: string;
          verified_users: string;
          google_users: string;
          recent_signups_24h: string;
          active_sessions: string;
          total_farms: string;
          total_entities: string;
        }>(`
          SELECT
            (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL)::text AS total_users,
            (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND email_verified = TRUE)::text AS verified_users,
            (SELECT COUNT(DISTINCT user_id) FROM user_identities WHERE provider = 'google')::text AS google_users,
            (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND created_at >= NOW() - interval '24 hours')::text AS recent_signups_24h,
            (SELECT COUNT(*) FROM user_sessions WHERE revoked_at IS NULL AND expires_at > NOW())::text AS active_sessions,
            fs.total_farms::text AS total_farms,
            fs.total_entities::text AS total_entities
          FROM get_platform_admin_farm_stats() fs
        `),
        query<{
          id: string;
          email: string;
          full_name: string;
          email_verified: boolean;
          status: string;
          created_at: string;
          last_login_at: string | null;
          providers: string[] | null;
          active_sessions: string;
        }>(`
          SELECT
            u.id,
            u.email,
            u.full_name,
            u.email_verified,
            u.status,
            u.created_at,
            u.last_login_at,
            ARRAY_REMOVE(ARRAY_AGG(DISTINCT ui.provider), NULL) AS providers,
            (
              SELECT COUNT(*)::text
              FROM user_sessions s
              WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > NOW()
            ) AS active_sessions
          FROM users u
          LEFT JOIN user_identities ui ON ui.user_id = u.id
          WHERE u.deleted_at IS NULL
          GROUP BY u.id
          ORDER BY u.created_at DESC
          LIMIT 100
        `),
        query<{
          id: string;
          event_type: string;
          user_id: string | null;
          created_at: string;
          email: string | null;
          metadata: Record<string, unknown> | null;
        }>(`
          SELECT l.id, l.event_type, l.user_id, l.created_at, u.email, l.metadata
          FROM security_audit_logs l
          LEFT JOIN users u ON u.id = l.user_id
          ORDER BY l.created_at DESC
          LIMIT 30
        `),
      ]);

      const s = statsRes.rows[0];
      sendJson(res, 200, {
        ok: true,
        mfaEnrollmentRecommended: !auth.mfaEnabled,
        stats: {
          totalUsers: Number(s?.total_users || 0),
          verifiedUsers: Number(s?.verified_users || 0),
          googleUsers: Number(s?.google_users || 0),
          recentSignups24h: Number(s?.recent_signups_24h || 0),
          activeSessions: Number(s?.active_sessions || 0),
          totalFarms: Number(s?.total_farms || 0),
          totalEntities: Number(s?.total_entities || 0),
        },
        users: usersRes.rows.map((u) => ({
          id: u.id,
          email: u.email,
          fullName: u.full_name,
          emailVerified: u.email_verified,
          status: u.status,
          createdAt: u.created_at,
          lastLoginAt: u.last_login_at,
          providers: u.providers || [],
          activeSessions: Number(u.active_sessions || 0),
        })),
        auditLogs: auditRes.rows.map((l) => ({
          id: l.id,
          eventType: l.event_type,
          email: l.email,
          createdAt: l.created_at,
          metadata: l.metadata || {},
        })),
      });
      return;
    }

    if (action === 'user-action' && req.method === 'POST') {
      const csrf = verifyCsrfProtection(req, auth.csrfTokenHash);
      if (!csrf.ok) {
        sendJson(res, 403, { ok: false, error: 'Solicitud rechazada por política de seguridad.' });
        return;
      }

      const rl = await checkRateLimit(`admin_action:${auth.userId}`, 30, 300, 600);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSeconds));
        sendJson(res, 429, { ok: false, error: 'Demasiadas acciones administrativas. Espera unos minutos.' });
        return;
      }

      const parsed = AdminActionSchema.safeParse(parseJsonBody(req));
      if (!parsed.success) {
        sendJson(res, 400, { ok: false, error: 'Parámetros inválidos.' });
        return;
      }

      const { userId, operation } = parsed.data;
      if (userId === auth.userId && operation === 'suspend') {
        sendJson(res, 400, { ok: false, error: 'No puedes suspender tu propia cuenta de administrador.' });
        return;
      }

      if (operation === 'revoke_sessions') {
        await query(`UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [userId]);
      } else if (operation === 'suspend') {
        await query(`UPDATE users SET status = 'locked', updated_at = NOW() WHERE id = $1`, [userId]);
        await query(`UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [userId]);
      } else if (operation === 'activate') {
        await query(`UPDATE users SET status = 'active', failed_login_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = $1`, [userId]);
      } else if (operation === 'verify_email') {
        await query(`UPDATE users SET email_verified = TRUE, updated_at = NOW() WHERE id = $1`, [userId]);
        await query(`UPDATE user_identities SET email_verified = TRUE WHERE user_id = $1`, [userId]);
      }

      await recordSecurityEvent(req, 'admin_user_action', auth.userId, {
        operation,
        targetUserId: userId,
      });
      sendJson(res, 200, { ok: true });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Admin endpoint not found.' });
  } catch (err) {
    logError('admin_error', err);
    sendJson(res, 500, { ok: false, error: 'Error interno en el panel de administración.' });
  }
}
