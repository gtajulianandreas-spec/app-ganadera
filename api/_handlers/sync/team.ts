import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { query, withTransaction, withUserTransaction } from '../../_lib/db.js';
import { hashIp, sha256 } from '../../_lib/crypto.js';
import { getServerPepper } from '../../_lib/env.js';
import { getClientIp, isNativeAppClient, parseJsonBody, sendJson, verifyCsrfProtection } from '../../_lib/http.js';
import { checkRateLimit } from '../../_lib/rateLimit.js';
import { createSessionCookies, getAuthenticatedSession } from '../../_lib/session.js';

const InviteRoleSchema = z.enum([
  'admin',
  'zootechnician',
  'investor',
  'veterinarian',
  'worker',
]);

const CreateInviteSchema = z.object({
  farmId: z.string().min(1).max(128),
  role: InviteRoleSchema,
  maxUses: z.number().int().min(1).max(50).default(1),
  expiresHours: z.number().int().min(1).max(168).default(48),
});

const JoinCodeSchema = z.object({
  code: z.string().min(4).max(32),
  fullName: z.string().trim().min(2).max(80),
  deviceLabel: z.string().trim().min(2).max(80),
  email: z.string().trim().email().optional().or(z.literal('')),
});

const MemberMutationSchema = z.object({
  farmId: z.string().min(1).max(128),
  targetUserId: z.string().uuid(),
  action: z.enum(['update_role', 'revoke', 'restore']),
  role: InviteRoleSchema.optional(),
});

function generateReadableInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) {
    part1 += alphabet[bytes[i] % alphabet.length];
    part2 += alphabet[bytes[i + 4] % alphabet.length];
  }
  return `MM-${part1}-${part2}`;
}

export async function handleMembers(req: VercelRequest, res: VercelResponse): Promise<void> {
  const session = await getAuthenticatedSession(req);
  if (!session) {
    sendJson(res, 401, { ok: false, error: 'Autenticación requerida' });
    return;
  }

  if (req.method === 'GET') {
    const rawFarmId = Array.isArray(req.query.farm_id) ? req.query.farm_id[0] : req.query.farm_id;
    const farmId = typeof rawFarmId === 'string' ? rawFarmId.trim() : '';
    if (!farmId) {
      sendJson(res, 400, { ok: false, error: 'farm_id requerido' });
      return;
    }

    const data = await withUserTransaction(session.userId, async (client) => {
      const meRes = await client.query<{ role: string }>(
        `SELECT role FROM farm_memberships WHERE farm_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
        [farmId, session.userId]
      );
      const myRole = meRes.rows[0]?.role || null;
      if (!myRole) {
        return { forbidden: true as const };
      }

      const membersRes = await client.query<{
        user_id: string;
        role: string;
        device_label: string | null;
        revoked_at: Date | null;
        created_at: Date;
        full_name: string;
        email: string | null;
        is_device_account: boolean;
      }>(
        `SELECT fm.user_id, fm.role, COALESCE(fm.device_label, u.device_label) AS device_label,
                fm.revoked_at, fm.created_at, u.full_name, u.email, u.is_device_account
         FROM farm_memberships fm
         INNER JOIN users u ON u.id = fm.user_id
         WHERE fm.farm_id = $1
         ORDER BY fm.created_at ASC`,
        [farmId]
      );

      let invites: Array<{
        id: string;
        codePreview: string;
        role: string;
        maxUses: number;
        usesCount: number;
        expiresAt: string;
        revokedAt: string | null;
        createdAt: string;
      }> = [];

      if (myRole === 'owner' || myRole === 'admin') {
        const invRes = await client.query<{
          id: string;
          code_preview: string;
          role: string;
          max_uses: number;
          uses_count: number;
          expires_at: Date;
          revoked_at: Date | null;
          created_at: Date;
        }>(
          `SELECT id, code_preview, role, max_uses, uses_count, expires_at, revoked_at, created_at
           FROM farm_invites
           WHERE farm_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
           ORDER BY created_at DESC
           LIMIT 20`,
          [farmId]
        );
        invites = invRes.rows.map((i) => ({
          id: i.id,
          codePreview: i.code_preview,
          role: i.role,
          maxUses: i.max_uses,
          usesCount: i.uses_count,
          expiresAt: i.expires_at.toISOString(),
          revokedAt: i.revoked_at ? i.revoked_at.toISOString() : null,
          createdAt: i.created_at.toISOString(),
        }));
      }

      return {
        forbidden: false as const,
        myRole,
        members: membersRes.rows.map((m) => ({
          userId: m.user_id,
          role: m.role,
          deviceLabel: m.device_label,
          fullName: m.full_name,
          email: myRole === 'owner' || myRole === 'admin' ? m.email : null,
          isDeviceAccount: m.is_device_account,
          revokedAt: m.revoked_at ? m.revoked_at.toISOString() : null,
          createdAt: m.created_at.toISOString(),
        })),
        invites,
      };
    });

    if (data.forbidden) {
      sendJson(res, 403, { ok: false, error: 'No perteneces a esta finca' });
      return;
    }

    sendJson(res, 200, { ok: true, ...data });
    return;
  }

  if (req.method === 'POST') {
    const csrf = verifyCsrfProtection(req, session.csrfTokenHash);
    if (!csrf.ok) {
      sendJson(res, 403, { ok: false, error: 'Validación CSRF fallida' });
      return;
    }

    const parsed = MemberMutationSchema.safeParse(parseJsonBody(req));
    if (!parsed.success) {
      sendJson(res, 400, { ok: false, error: 'Parámetros inválidos' });
      return;
    }

    const { farmId, targetUserId, action, role } = parsed.data;
    const outcome = await withUserTransaction(session.userId, async (client) => {
      const meRes = await client.query<{ role: string }>(
        `SELECT role FROM farm_memberships WHERE farm_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
        [farmId, session.userId]
      );
      const myRole = meRes.rows[0]?.role;
      if (!myRole || (myRole !== 'owner' && myRole !== 'admin')) {
        return { ok: false as const, error: 'Solo el propietario o administrador puede gestionar miembros.', status: 403 };
      }

      const targetRes = await client.query<{ role: string }>(
        `SELECT role FROM farm_memberships WHERE farm_id = $1 AND user_id = $2`,
        [farmId, targetUserId]
      );
      const targetRole = targetRes.rows[0]?.role;
      if (!targetRole) {
        return { ok: false as const, error: 'Miembro no encontrado en esta finca.', status: 404 };
      }
      if (targetRole === 'owner') {
        return { ok: false as const, error: 'No se puede revocar ni degradar al propietario de la finca.', status: 400 };
      }
      if (role === 'admin' && myRole !== 'owner') {
        return { ok: false as const, error: 'Solo el propietario puede asignar el rol Administrador.', status: 403 };
      }

      if (action === 'update_role') {
        if (!role) return { ok: false as const, error: 'Rol requerido.', status: 400 };
        await client.query(
          `UPDATE farm_memberships SET role = $1, updated_at = NOW() WHERE farm_id = $2 AND user_id = $3`,
          [role, farmId, targetUserId]
        );
      } else if (action === 'revoke') {
        await client.query(
          `UPDATE farm_memberships SET revoked_at = NOW(), updated_at = NOW() WHERE farm_id = $1 AND user_id = $2`,
          [farmId, targetUserId]
        );
        // Only revoke global sessions for device-only accounts that have no other active farm memberships
        const targetInfoRes = await client.query<{ is_device_account: boolean; has_other_active_farm: boolean }>(
          `SELECT u.is_device_account,
                  user_has_other_active_farm(u.id, $2) AS has_other_active_farm
           FROM users u
           WHERE u.id = $1`,
          [targetUserId, farmId]
        );
        const targetInfo = targetInfoRes.rows[0];
        if (targetInfo?.is_device_account && !targetInfo.has_other_active_farm) {
          await client.query(
            `UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
            [targetUserId]
          );
        }
      } else if (action === 'restore') {
        await client.query(
          `UPDATE farm_memberships SET revoked_at = NULL, updated_at = NOW() WHERE farm_id = $1 AND user_id = $2`,
          [farmId, targetUserId]
        );
      }

      await client.query(
        `INSERT INTO farm_entity_audit_logs (
           farm_id, actor_user_id, actor_name, actor_role, entity_type, entity_id, action_type, changed_fields, summary
         ) VALUES ($1, $2, $3, $4, 'membership', $5, $6, $7, $8::jsonb)`,
        [
          farmId,
          session.userId,
          session.fullName,
          myRole,
          targetUserId,
          action,
          role ? ['role'] : ['revokedAt'],
          JSON.stringify({ targetRoleBefore: targetRole, roleAfter: role || null }),
        ]
      );

      return { ok: true as const };
    });

    if (!outcome.ok) {
      sendJson(res, outcome.status, { ok: false, error: outcome.error });
      return;
    }

    sendJson(res, 200, { ok: true });
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method not allowed' });
}

export async function handleInvites(req: VercelRequest, res: VercelResponse): Promise<void> {
  const session = await getAuthenticatedSession(req);
  if (!session) {
    sendJson(res, 401, { ok: false, error: 'Autenticación requerida' });
    return;
  }

  const csrf = verifyCsrfProtection(req, session.csrfTokenHash);
  if (!csrf.ok) {
    sendJson(res, 403, { ok: false, error: 'Validación CSRF fallida' });
    return;
  }

  if (req.method === 'POST') {
    const parsed = CreateInviteSchema.safeParse(parseJsonBody(req));
    if (!parsed.success) {
      sendJson(res, 400, { ok: false, error: 'Datos de invitación inválidos' });
      return;
    }

    const { farmId, role, maxUses, expiresHours } = parsed.data;
    const rawCode = generateReadableInviteCode();
    const codeHash = sha256(rawCode.replace(/[^A-Z0-9]/g, '').toUpperCase());
    const codePreview = `${rawCode.slice(0, 7)}••`;

    const created = await withUserTransaction(session.userId, async (client) => {
      const meRes = await client.query<{ role: string }>(
        `SELECT role FROM farm_memberships WHERE farm_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
        [farmId, session.userId]
      );
      const myRole = meRes.rows[0]?.role;
      if (!myRole || (myRole !== 'owner' && myRole !== 'admin')) {
        return { ok: false as const, error: 'Solo propietario o administrador puede crear códigos.', status: 403 };
      }
      if (role === 'admin' && myRole !== 'owner') {
        return { ok: false as const, error: 'Solo el propietario puede invitar administradores.', status: 403 };
      }

      const ins = await client.query<{ id: string; expires_at: Date }>(
        `INSERT INTO farm_invites (farm_id, code_hash, code_preview, role, max_uses, created_by_user_id, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW() + ($7 || ' hours')::interval)
         RETURNING id, expires_at`,
        [farmId, codeHash, codePreview, role, maxUses, session.userId, expiresHours]
      );

      return {
        ok: true as const,
        invite: {
          id: ins.rows[0].id,
          inviteCode: rawCode,
          codePreview,
          role,
          maxUses,
          expiresAt: ins.rows[0].expires_at.toISOString(),
        },
      };
    });

    if (!created.ok) {
      sendJson(res, created.status, { ok: false, error: created.error });
      return;
    }

    sendJson(res, 200, { ok: true, invite: created.invite });
    return;
  }

  if (req.method === 'DELETE') {
    const rawId = Array.isArray(req.query.invite_id) ? req.query.invite_id[0] : req.query.invite_id;
    const rawFarmId = Array.isArray(req.query.farm_id) ? req.query.farm_id[0] : req.query.farm_id;
    if (!rawId || !rawFarmId) {
      sendJson(res, 400, { ok: false, error: 'invite_id y farm_id requeridos' });
      return;
    }
    const revoked = await withUserTransaction(session.userId, async (client) => {
      const meRes = await client.query<{ role: string }>(
        `SELECT role FROM farm_memberships WHERE farm_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
        [rawFarmId, session.userId]
      );
      const myRole = meRes.rows[0]?.role;
      if (!myRole || (myRole !== 'owner' && myRole !== 'admin')) {
        return { ok: false as const, status: 403, error: 'Solo propietario o administrador puede revocar códigos.' };
      }
      await client.query(
        `UPDATE farm_invites SET revoked_at = NOW() WHERE id = $1 AND farm_id = $2`,
        [rawId, rawFarmId]
      );
      return { ok: true as const };
    });
    if (!revoked.ok) {
      sendJson(res, revoked.status, { ok: false, error: revoked.error });
      return;
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method not allowed' });
}

export async function handleJoinCode(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  const existingSession = await getAuthenticatedSession(req).catch(() => null);
  const csrf = verifyCsrfProtection(req, existingSession?.csrfTokenHash);
  if (!csrf.ok) {
    sendJson(res, 403, { ok: false, error: 'Validación CSRF fallida' });
    return;
  }

  const ipHash = hashIp(getClientIp(req), getServerPepper());
  const rl = await checkRateLimit(`farm_join:${ipHash}`, 10, 300, 600);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSeconds));
    sendJson(res, 429, { ok: false, error: 'Demasiados intentos. Espera unos minutos.' });
    return;
  }

  const parsed = JoinCodeSchema.safeParse(parseJsonBody(req));
  if (!parsed.success) {
    sendJson(res, 400, { ok: false, error: 'Completa el código, tu nombre y el nombre del dispositivo.' });
    return;
  }

  const normalizedCode = parsed.data.code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const codeHash = sha256(normalizedCode);

  try {
    const joined = await withTransaction(async (client) => {
      const invRes = await client.query<{
        id: string;
        farm_id: string;
        role: string;
        max_uses: number;
        uses_count: number;
        created_by_user_id: string;
      }>(
        `SELECT id, farm_id, role, max_uses, uses_count, created_by_user_id
         FROM lookup_active_farm_invite($1)`,
        [codeHash]
      );

      const invite = invRes.rows[0];
      if (!invite || invite.uses_count >= invite.max_uses) {
        return { ok: false as const, error: 'Código de finca inválido, vencido o agotado.', status: 404 };
      }

      let targetUserId = existingSession?.userId || null;
      let userFullName = existingSession?.fullName || parsed.data.fullName;

      if (targetUserId) {
        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [targetUserId]);
        const currentMembership = await client.query<{ role: string; revoked_at: Date | null }>(
          `SELECT role, revoked_at FROM farm_memberships WHERE farm_id = $1 AND user_id = $2`,
          [invite.farm_id, targetUserId]
        );
        if (currentMembership.rows[0]?.role === 'owner' && !currentMembership.rows[0].revoked_at) {
          return { ok: false as const, error: 'Ya eres el propietario de esta finca.', status: 400 };
        }
      }

      if (!targetUserId) {
        const optionalEmail = parsed.data.email?.trim().toLowerCase() || null;
        if (optionalEmail) {
          const dupEmail = await client.query<{ id: string }>(
            `SELECT id FROM users WHERE LOWER(email) = $1 AND deleted_at IS NULL LIMIT 1`,
            [optionalEmail]
          );
          if (dupEmail.rowCount && dupEmail.rowCount > 0) {
            return {
              ok: false as const,
              error: 'Ese correo ya está registrado. Inicia sesión primero y luego únete con el código de finca.',
              status: 409,
            };
          }
        }
      }

      // Atomically consume the invite via SECURITY DEFINER helper before writing user/membership
      const consumeRes = await client.query<{ consumed: boolean }>(
        `SELECT consume_farm_invite($1, $2) AS consumed`,
        [invite.id, codeHash]
      );
      if (!consumeRes.rows[0]?.consumed) {
        return { ok: false as const, error: 'Código de finca inválido, vencido o agotado.', status: 404 };
      }

      if (!targetUserId) {
        const optionalEmail = parsed.data.email?.trim().toLowerCase() || null;
        const userIns = await client.query<{ id: string }>(
          `INSERT INTO users (
             email, email_verified, full_name, role, status, is_device_account, device_label, created_by_user_id
           ) VALUES ($1, FALSE, $2, $3, 'active', TRUE, $4, $5)
           RETURNING id`,
          [optionalEmail, parsed.data.fullName, invite.role, parsed.data.deviceLabel, invite.created_by_user_id]
        );
        targetUserId = userIns.rows[0].id;
        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [targetUserId]);
      }

      await client.query(
        `INSERT INTO farm_memberships (farm_id, user_id, role, device_label, joined_via_invite_id, revoked_at)
         VALUES ($1, $2, $3, $4, $5, NULL)
         ON CONFLICT (farm_id, user_id)
         DO UPDATE SET
           role = EXCLUDED.role,
           device_label = EXCLUDED.device_label,
           joined_via_invite_id = EXCLUDED.joined_via_invite_id,
           revoked_at = NULL,
           updated_at = NOW()`,
        [invite.farm_id, targetUserId, invite.role, parsed.data.deviceLabel, invite.id]
      );

      return {
        ok: true as const,
        userId: targetUserId,
        fullName: userFullName,
        farmId: invite.farm_id,
        role: invite.role,
        deviceLabel: parsed.data.deviceLabel,
        mintNewSession: !existingSession,
      };
    });

    if (!joined.ok) {
      sendJson(res, joined.status, { ok: false, error: joined.error });
      return;
    }

    let nativeSessionToken: string | undefined;
    if (joined.mintNewSession) {
      const created = await createSessionCookies(req, res, joined.userId);
      if (isNativeAppClient(req)) {
        nativeSessionToken = created.rawSessionToken;
      }
    }

    sendJson(res, 200, {
      ok: true,
      ...(nativeSessionToken ? { nativeSessionToken } : {}),
      farmId: joined.farmId,
      role: joined.role,
      userId: joined.userId,
      fullName: joined.fullName,
      deviceLabel: joined.deviceLabel,
    });
  } catch (err) {
    console.error('[FARM JOIN CODE ERROR]', err);
    sendJson(res, 500, { ok: false, error: 'Error al unirse a la finca con código' });
  }
}

export async function handleAuditLog(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  const session = await getAuthenticatedSession(req);
  if (!session) {
    sendJson(res, 401, { ok: false, error: 'Autenticación requerida' });
    return;
  }

  const rawFarmId = Array.isArray(req.query.farm_id) ? req.query.farm_id[0] : req.query.farm_id;
  const farmId = typeof rawFarmId === 'string' ? rawFarmId.trim() : '';
  if (!farmId) {
    sendJson(res, 400, { ok: false, error: 'farm_id requerido' });
    return;
  }

  const result = await withUserTransaction(session.userId, async (client) => {
    const meRes = await client.query<{ role: string }>(
      `SELECT role FROM farm_memberships WHERE farm_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [farmId, session.userId]
    );
    const myRole = meRes.rows[0]?.role;
    if (!myRole || (myRole !== 'owner' && myRole !== 'admin')) {
      return { forbidden: true as const, logs: [] };
    }
    const resRows = await client.query<{
      id: string;
      actor_name: string | null;
      actor_role: string | null;
      entity_type: string;
      entity_id: string;
      action_type: string;
      changed_fields: string[];
      summary: Record<string, unknown>;
      created_at: Date;
    }>(
      `SELECT id, actor_name, actor_role, entity_type, entity_id, action_type, changed_fields, summary, created_at
       FROM farm_entity_audit_logs
       WHERE farm_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [farmId]
    );
    return {
      forbidden: false as const,
      logs: resRows.rows.map((r) => ({
        id: r.id,
        actorName: r.actor_name || 'Usuario',
        actorRole: r.actor_role || 'member',
        entityType: r.entity_type,
        entityId: r.entity_id,
        actionType: r.action_type,
        changedFields: r.changed_fields || [],
        summary: r.summary || {},
        createdAt: r.created_at.toISOString(),
      })),
    };
  });

  if (result.forbidden) {
    sendJson(res, 403, { ok: false, error: 'Solo propietario o administrador puede ver la auditoría.' });
    return;
  }

  // Ensure query is imported/used cleanly if needed
  void query;
  sendJson(res, 200, { ok: true, logs: result.logs });
}
