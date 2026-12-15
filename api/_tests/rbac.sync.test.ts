import { describe, it, expect } from 'vitest';
import {
  canMutateEntity,
  canReadEntityType,
  mergeMasterPayload,
} from '../_lib/rbac.js';

describe('Server RBAC Matrix (api/_lib/rbac.ts)', () => {
  it('blocks finance reads and mutations for worker and veterinarian', () => {
    expect(canReadEntityType('worker', 'finance')).toBe(false);
    expect(canReadEntityType('veterinarian', 'finance')).toBe(false);
    expect(canReadEntityType('zootechnician', 'finance')).toBe(false);
    expect(canReadEntityType('owner', 'finance')).toBe(true);
    expect(canReadEntityType('admin', 'finance')).toBe(true);
    expect(canReadEntityType('investor', 'finance')).toBe(true);

    expect(canMutateEntity('worker', 'finance', 'create')).toBe(false);
    expect(canMutateEntity('veterinarian', 'finance', 'create')).toBe(false);
    expect(canMutateEntity('investor', 'animal', 'create')).toBe(false);
  });

  it('enforces delete & farm boundaries across owner, admin, worker, veterinarian', () => {
    expect(canMutateEntity('owner', 'farm', 'delete')).toBe(true);
    expect(canMutateEntity('admin', 'farm', 'delete')).toBe(false);
    expect(canMutateEntity('worker', 'animal', 'delete')).toBe(false);
    expect(canMutateEntity('worker', 'animal', 'update')).toBe(true);
    expect(canMutateEntity('worker', 'milking', 'create')).toBe(true);
    expect(canMutateEntity('veterinarian', 'health', 'create')).toBe(true);
    expect(canMutateEntity('veterinarian', 'animal', 'delete')).toBe(false);
  });
});

describe('Field-Level Merge & Critical Conflict Detection', () => {
  it('preserves concurrent non-overlapping field edits on the same animal', () => {
    const res = mergeMasterPayload({
      entityType: 'animal',
      entityId: 'anm-1',
      existingPayload: {
        id: 'anm-1',
        farmId: 'f-1',
        earTagCode: '101',
        status: 'active',
        lotId: 'lot-pradera',
        notes: 'Sin novedades',
        updatedAt: 2000,
      },
      existingClocks: {
        lotId: '000000000002000:0001:devA',
        notes: '000000000001000:0001:devA',
      },
      existingVersion: 2,
      incomingPayload: {
        id: 'anm-1',
        farmId: 'f-1',
        earTagCode: '101',
        status: 'active',
        lotId: 'lot-old',
        notes: 'Cojera leve revisada hoy',
        updatedAt: 3000,
      },
      incomingClocks: {
        lotId: '000000000001000:0001:devB', // older than devA's lotId change
        notes: '000000000003000:0001:devB', // newer than devA's notes
      },
      baseVersion: 1,
    });

    expect(res.conflicts).toHaveLength(0);
    expect(res.mergedPayload.lotId).toBe('lot-pradera');
    expect(res.mergedPayload.notes).toBe('Cojera leve revisada hoy');
  });

  it('flags a critical conflict when concurrent edits alter status or birthDate unless forced by owner/admin', () => {
    const baseOpts = {
      entityType: 'animal' as const,
      entityId: 'anm-1',
      existingPayload: {
        id: 'anm-1',
        earTagCode: '101',
        status: 'sold',
        birthDate: '2023-05-10',
        updatedAt: 2000,
      },
      existingClocks: {
        status: '000000000002000:0001:devA',
      },
      existingVersion: 2,
      incomingPayload: {
        id: 'anm-1',
        earTagCode: '101',
        status: 'active',
        birthDate: '2023-05-10',
        updatedAt: 3000,
      },
      incomingClocks: {
        status: '000000000003000:0001:devB',
      },
      baseVersion: 1,
    };

    const flagged = mergeMasterPayload(baseOpts);
    expect(flagged.conflicts).toHaveLength(1);
    expect(flagged.conflicts[0].field).toBe('status');
    expect(flagged.mergedPayload.status).toBe('sold');

    const resolved = mergeMasterPayload({
      ...baseOpts,
      forceResolution: true,
      canResolveCritical: true,
    });
    expect(resolved.conflicts).toHaveLength(0);
    expect(resolved.mergedPayload.status).toBe('active');
  });
});
