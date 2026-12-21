import type { VercelRequest, VercelResponse } from '@vercel/node';
import { withUserTransaction } from '../../_lib/db.js';
import { resolveEffectiveEntitlement } from '../../_lib/billing.js';
import { sendJson } from '../../_lib/http.js';
import { checkRateLimit } from '../../_lib/rateLimit.js';
import { canReadEntityType } from '../../_lib/rbac.js';
import { getAuthenticatedSession, refreshSessionCookiesIfNeeded } from '../../_lib/session.js';
import { logError } from '../../_lib/logger.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  try {
    const session = await getAuthenticatedSession(req);
    if (!session) {
      sendJson(res, 401, { ok: false, error: 'Autenticación requerida' });
      return;
    }

    refreshSessionCookiesIfNeeded(req, res, session);

    const rl = await checkRateLimit(`sync_pull:${session.userId}`, 120, 60, 60);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      sendJson(res, 429, { ok: false, error: 'Demasiadas solicitudes de lectura' });
      return;
    }

    const rawSince = Array.isArray(req.query.since_seq) ? req.query.since_seq[0] : req.query.since_seq;
    const rawLimit = Array.isArray(req.query.limit) ? req.query.limit[0] : req.query.limit;
    const rawFarmId = Array.isArray(req.query.farm_id) ? req.query.farm_id[0] : req.query.farm_id;
    const scopedFarmId = typeof rawFarmId === 'string' && rawFarmId.trim() ? rawFarmId.trim() : null;

    const sinceSeq = Math.max(0, Number.parseInt(String(rawSince || '0'), 10) || 0);
    const limit = Math.min(200, Math.max(1, Number.parseInt(String(rawLimit || '100'), 10) || 100));

    const result = await withUserTransaction(session.userId, async (client) => {
      const membershipsRes = await client.query<{
        farm_id: string;
        role: string;
        device_label: string | null;
      }>(
        `SELECT farm_id, role, device_label
         FROM farm_memberships
         WHERE user_id = $1 AND revoked_at IS NULL`,
        [session.userId]
      );

      const rowsRes = await client.query<{
        farm_id: string;
        entity_type: string;
        entity_id: string;
        payload: Record<string, unknown>;
        version: number;
        field_clocks: Record<string, string> | null;
        deleted_at: Date | null;
        server_seq: string;
        member_role: string;
      }>(
        `SELECT fe.farm_id, fe.entity_type, fe.entity_id, fe.payload, fe.version,
                fe.field_clocks, fe.deleted_at, fe.server_seq, fm.role AS member_role
         FROM farm_entities fe
         INNER JOIN farm_memberships fm
           ON fm.farm_id = fe.farm_id
          AND fm.user_id = $1
          AND fm.revoked_at IS NULL
         WHERE fe.server_seq > $2
           AND ($3::text IS NULL OR fe.farm_id = $3)
         ORDER BY fe.server_seq ASC
         LIMIT $4`,
        [session.userId, sinceSeq, scopedFarmId, limit + 1]
      );

      const hasMore = rowsRes.rows.length > limit;
      const slice = hasMore ? rowsRes.rows.slice(0, limit) : rowsRes.rows;

      let latestSeq = sinceSeq;
      const changes = [];
      for (const row of slice) {
        const seq = Number(row.server_seq);
        if (seq > latestSeq) latestSeq = seq;
        if (!canReadEntityType(row.member_role, row.entity_type)) {
          continue;
        }
        changes.push({
          farmId: row.farm_id,
          entityType: row.entity_type,
          entityId: row.entity_id,
          payload: {
            ...row.payload,
            ...(row.deleted_at ? { deletedAt: row.deleted_at.getTime() } : {}),
            ...(row.field_clocks ? { fieldClocks: row.field_clocks } : {}),
          },
          version: row.version,
          deleted: row.deleted_at !== null,
          serverSeq: seq,
        });
      }

      return {
        changes,
        latestSeq,
        hasMore,
        memberships: membershipsRes.rows.map((m) => ({
          farmId: m.farm_id,
          role: m.role,
          deviceLabel: m.device_label,
        })),
      };
    });

    const license = await resolveEffectiveEntitlement(session.userId, scopedFarmId).catch(() => null);
    sendJson(res, 200, {
      ok: true,
      ...result,
      entitlement: license?.entitlement || null,
      leaseToken: license?.leaseToken || null,
    });
  } catch (err) {
    logError('sync_pull_error', err);
    sendJson(res, 500, { ok: false, error: 'Error interno al consultar sincronización' });
  }
}
