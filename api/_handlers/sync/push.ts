import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { query, withUserTransaction } from '../../_lib/db.js';
import { resolveEffectiveEntitlement } from '../../_lib/billing.js';
import { parseJsonBody, sendJson, verifyCsrfProtection } from '../../_lib/http.js';
import { checkRateLimit } from '../../_lib/rateLimit.js';
import {
  APPEND_ONLY_EVENT_TYPES,
  MASTER_ENTITY_TYPES,
  canMutateEntity,
  diffChangedFields,
  mergeMasterPayload,
  type CriticalFieldConflict,
  type MasterEntityType,
  type SyncEntityType,
} from '../../_lib/rbac.js';
import { getAuthenticatedSession } from '../../_lib/session.js';
import { logError } from '../../_lib/logger.js';

const MAX_INLINE_IMAGE_DATA_URL_LENGTH = 35_000;
const MAX_ACTION_PAYLOAD_BYTES = 65_536;

const SyncActionSchema = z.object({
  id: z.string().min(1).max(128),
  entityType: z.enum([
    'farm',
    'animal',
    'lot',
    'pasture',
    'reproduction',
    'milking',
    'weight',
    'health',
    'finance',
    'inventory',
    'nutrition_plan',
    'farm_task',
    'health_schedule',
  ]),
  actionType: z.enum(['create', 'update', 'delete']),
  entityId: z.string().min(1).max(128),
  payload: z.record(z.string(), z.unknown()),
  timestamp: z.number().optional(),
  baseVersion: z.number().optional(),
  clientHlc: z.string().max(128).optional(),
  fieldClocks: z.record(z.string(), z.string()).optional(),
  forceResolution: z.boolean().optional(),
});

const PushBodySchema = z.object({
  actions: z.array(SyncActionSchema).min(1).max(100),
});

function sanitizeLightCloudPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const clean = { ...payload };
  if (
    typeof clean.photoUrl === 'string' &&
    clean.photoUrl.startsWith('data:image/') &&
    clean.photoUrl.length > MAX_INLINE_IMAGE_DATA_URL_LENGTH
  ) {
    delete clean.photoUrl;
    clean.photoLocalOnly = true;
  }
  return clean;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  try {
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

    const rl = await checkRateLimit(`sync_push:${session.userId}`, 60, 60, 120);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      sendJson(res, 429, { ok: false, error: 'Demasiadas solicitudes de sincronización' });
      return;
    }

    const body = parseJsonBody(req);
    const parsed = PushBodySchema.safeParse(body);
    if (!parsed.success) {
      sendJson(res, 400, { ok: false, error: 'Formato de lote de sincronización inválido' });
      return;
    }

    const result = await withUserTransaction(session.userId, async (client) => {
      const appliedIds: string[] = [];
      const rejected: Array<{ id: string; reason: string }> = [];
      const conflicts: CriticalFieldConflict[] = [];
      let latestSeq = 0;

      for (const action of parsed.data.actions) {
        const idempRes = await client.query<{ event_id: string }>(
          `INSERT INTO sync_applied_events (event_id, user_id)
           VALUES ($1, $2)
           ON CONFLICT (event_id) DO NOTHING
           RETURNING event_id`,
          [action.id, session.userId]
        );

        if (idempRes.rows.length === 0) {
          appliedIds.push(action.id);
          continue;
        }

        const rawFarmId =
          action.entityType === 'farm'
            ? action.entityId
            : typeof action.payload.farmId === 'string'
            ? action.payload.farmId
            : '';
        const farmId = rawFarmId.trim();

        if (!farmId || farmId.length > 128) {
          await client.query(`DELETE FROM sync_applied_events WHERE event_id = $1`, [action.id]);
          rejected.push({ id: action.id, reason: 'Missing or invalid farmId' });
          continue;
        }

        if (action.entityType === 'farm' && action.actionType === 'create') {
          const existingOwnerRes = await client.query<{ has_other: boolean }>(
            `SELECT farm_has_other_active_member($1, $2) AS has_other`,
            [farmId, session.userId]
          );
          if (existingOwnerRes.rows[0]?.has_other) {
            await client.query(`DELETE FROM sync_applied_events WHERE event_id = $1`, [action.id]);
            rejected.push({ id: action.id, reason: 'Farm already exists and belongs to another user' });
            continue;
          }
          await client.query(
            `INSERT INTO farm_memberships (farm_id, user_id, role)
             VALUES ($1, $2, 'owner')
             ON CONFLICT (farm_id, user_id) DO NOTHING`,
            [farmId, session.userId]
          );
        }

        const memberRes = await client.query<{ role: string }>(
          `SELECT role FROM farm_memberships WHERE farm_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
          [farmId, session.userId]
        );

        const role = memberRes.rows[0]?.role;
        if (!role || !canMutateEntity(role, action.entityType, action.actionType)) {
          await client.query(`DELETE FROM sync_applied_events WHERE event_id = $1`, [action.id]);
          rejected.push({ id: action.id, reason: `RBAC_FORBIDDEN:${role || 'none'}:${action.entityType}:${action.actionType}` });
          continue;
        }

        // Append-only protection for domain operational events
        if (
          APPEND_ONLY_EVENT_TYPES.has(action.entityType as SyncEntityType) &&
          action.actionType === 'update'
        ) {
          await client.query(`DELETE FROM sync_applied_events WHERE event_id = $1`, [action.id]);
          rejected.push({ id: action.id, reason: 'APPEND_ONLY_EVENT_IMMUTABLE' });
          continue;
        }

        const { entitlement } = await resolveEffectiveEntitlement(session.userId, farmId);
        if (!entitlement.writeAllowed) {
          await client.query(`DELETE FROM sync_applied_events WHERE event_id = $1`, [action.id]);
          rejected.push({ id: action.id, reason: 'BILLING_READ_ONLY' });
          continue;
        }

        const cleanIncomingPayload = sanitizeLightCloudPayload(action.payload);
        if (Buffer.byteLength(JSON.stringify(cleanIncomingPayload), 'utf8') > MAX_ACTION_PAYLOAD_BYTES) {
          await client.query(`DELETE FROM sync_applied_events WHERE event_id = $1`, [action.id]);
          rejected.push({ id: action.id, reason: 'PAYLOAD_TOO_LARGE' });
          continue;
        }
        const isFarmManager = role === 'owner' || role === 'admin';
        const canForceRestore = Boolean(action.forceResolution && isFarmManager);
        const version =
          typeof cleanIncomingPayload.version === 'number' && Number.isFinite(cleanIncomingPayload.version)
            ? Math.max(1, Math.floor(cleanIncomingPayload.version))
            : 1;

        const existingRes = await client.query<{
          payload: Record<string, unknown>;
          version: number;
          field_clocks: Record<string, string> | null;
          deleted_at: Date | null;
        }>(
          `SELECT payload, version, field_clocks, deleted_at
           FROM farm_entities
           WHERE farm_id = $1 AND entity_type = $2 AND entity_id = $3`,
          [farmId, action.entityType, action.entityId]
        );

        const existing = existingRes.rows[0];
        let payloadToStore = cleanIncomingPayload;
        let clocksToStore: Record<string, string> = action.fieldClocks || {};
        let nextVersion = version;
        let changedFields = diffChangedFields(existing?.payload || null, cleanIncomingPayload);

        // Soft-delete resurrection protection on stale updates or create collisions
        if (
          existing?.deleted_at &&
          (action.actionType === 'update' || action.actionType === 'create') &&
          !canForceRestore
        ) {
          await client.query(`DELETE FROM sync_applied_events WHERE event_id = $1`, [action.id]);
          rejected.push({ id: action.id, reason: 'ENTITY_SOFT_DELETED_RESTORE_REQUIRED' });
          continue;
        }

        // Field-level merge for master records (`farm`, `animal`, `lot`, `pasture`)
        if (
          existing &&
          !existing.deleted_at &&
          action.actionType === 'update' &&
          MASTER_ENTITY_TYPES.has(action.entityType as SyncEntityType)
        ) {
          const mergeRes = mergeMasterPayload({
            entityType: action.entityType as MasterEntityType,
            entityId: action.entityId,
            existingPayload: existing.payload,
            existingClocks: existing.field_clocks || {},
            existingVersion: existing.version,
            incomingPayload: cleanIncomingPayload,
            incomingClocks: action.fieldClocks || (cleanIncomingPayload.fieldClocks as Record<string, string> | undefined),
            incomingClientHlc: action.clientHlc || (typeof cleanIncomingPayload.clientHlc === 'string' ? cleanIncomingPayload.clientHlc : undefined),
            baseVersion: action.baseVersion ?? version - 1,
            forceResolution: canForceRestore,
            canResolveCritical: isFarmManager,
          });

          payloadToStore = mergeRes.mergedPayload;
          clocksToStore = mergeRes.mergedClocks;
          changedFields = mergeRes.changedFields;
          nextVersion = Math.max(existing.version, version) + 1;
          payloadToStore.version = nextVersion;

          if (mergeRes.conflicts.length > 0) {
            conflicts.push(...mergeRes.conflicts);
          }
        }

        // If this event replaces/corrects a voided event (`replacesEventId`), verify caller may supersede it
        if (
          APPEND_ONLY_EVENT_TYPES.has(action.entityType as SyncEntityType) &&
          action.actionType === 'create' &&
          typeof cleanIncomingPayload.replacesEventId === 'string' &&
          cleanIncomingPayload.replacesEventId.trim()
        ) {
          const oldId = cleanIncomingPayload.replacesEventId.trim();
          const oldRes = await client.query<{ owner_user_id: string }>(
            `SELECT owner_user_id
             FROM farm_entities
             WHERE farm_id = $1 AND entity_type = $2 AND entity_id = $3 AND deleted_at IS NULL`,
            [farmId, action.entityType, oldId]
          );
          const oldRow = oldRes.rows[0];
          if (oldRow) {
            const canSupersede =
              isFarmManager ||
              canMutateEntity(role, action.entityType, 'delete') ||
              oldRow.owner_user_id === session.userId;
            if (!canSupersede) {
              await client.query(`DELETE FROM sync_applied_events WHERE event_id = $1`, [action.id]);
              rejected.push({ id: action.id, reason: 'RBAC_FORBIDDEN_SUPERSEDE' });
              continue;
            }
            await client.query(
              `UPDATE farm_entities
               SET payload = jsonb_set(payload, '{supersededBy}', to_jsonb($1::text), true),
                   deleted_at = NOW(),
                   server_seq = nextval('farm_entities_seq_global'),
                   updated_at = NOW()
               WHERE farm_id = $2 AND entity_type = $3 AND entity_id = $4`,
              [action.entityId, farmId, action.entityType, oldId]
            );
          }
        }

        const upsertRes = await client.query<{ server_seq: string }>(
          `INSERT INTO farm_entities (
             farm_id, entity_type, entity_id, owner_user_id, payload, version, field_clocks, client_hlc, last_modified_by, deleted_at, server_seq, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8, $4,
             CASE WHEN $9 = 'delete' THEN NOW() ELSE NULL END,
             nextval('farm_entities_seq_global'),
             NOW()
           )
           ON CONFLICT (farm_id, entity_type, entity_id)
           DO UPDATE SET
             payload = CASE
               WHEN farm_entities.deleted_at IS NOT NULL AND $9 = 'update' AND NOT $10 THEN farm_entities.payload
               ELSE EXCLUDED.payload
             END,
             version = GREATEST(farm_entities.version, EXCLUDED.version) + 1,
             field_clocks = COALESCE(farm_entities.field_clocks, '{}'::jsonb) || EXCLUDED.field_clocks,
             client_hlc = COALESCE(EXCLUDED.client_hlc, farm_entities.client_hlc),
             last_modified_by = EXCLUDED.last_modified_by,
             deleted_at = CASE
               WHEN $9 = 'delete' THEN NOW()
               WHEN $10 THEN NULL
               ELSE farm_entities.deleted_at
             END,
             server_seq = nextval('farm_entities_seq_global'),
             updated_at = NOW()
           RETURNING server_seq`,
          [
            farmId,
            action.entityType,
            action.entityId,
            session.userId,
            JSON.stringify(payloadToStore),
            nextVersion,
            JSON.stringify(clocksToStore),
            action.clientHlc || null,
            action.actionType,
            canForceRestore,
          ]
        );

        const seq = Number(upsertRes.rows[0]?.server_seq || 0);
        if (seq > latestSeq) latestSeq = seq;
        appliedIds.push(action.id);

        // Protected audit entry (TASK-112)
        await client.query(
          `INSERT INTO farm_entity_audit_logs (
             farm_id, actor_user_id, actor_name, actor_role, entity_type, entity_id, action_type, changed_fields, summary
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
          [
            farmId,
            session.userId,
            session.fullName,
            role,
            action.entityType,
            action.entityId,
            action.actionType,
            changedFields.slice(0, 25),
            JSON.stringify({
              earTagCode: typeof payloadToStore.earTagCode === 'string' ? payloadToStore.earTagCode : undefined,
              name: typeof payloadToStore.name === 'string' ? payloadToStore.name : undefined,
              hasCriticalConflict: conflicts.some((c) => c.entityId === action.entityId),
            }),
          ]
        );
      }

      return { appliedIds, rejected, conflicts, latestSeq };
    });

    sendJson(res, 200, { ok: true, ...result });
  } catch (err) {
    logError('sync_push_error', err);
    sendJson(res, 500, { ok: false, error: 'Error interno al sincronizar cambios' });
  }
}
