import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Dexie from 'dexie';
import {
  decryptBackupJson,
  encryptBackupJson,
  isEncryptedBackupEnvelope,
} from '../../utils/backupCrypto';
import { purgeUserLocalData, switchDatabaseTenant } from '../../db';
import { AI_LOCAL_ONLY_STORAGE_KEY, AiAssistantService } from '../aiAssistant';

describe('Phase 4 Data Protection & Privacy Controls', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('encrypts and decrypts backup payloads with AES-256-GCM + PBKDF2 and rejects wrong password or tampering (SEC-12)', async () => {
    const sample = JSON.stringify({ metadata: { app: 'MUUMORIA' }, tables: { animals: [{ id: 'a1' }] } });
    const env = await encryptBackupJson(sample, 'clave-segura-finca-2026');

    expect(isEncryptedBackupEnvelope(env)).toBe(true);
    expect(env.ciphertext).not.toContain('MUUMORIA');
    expect(await decryptBackupJson(env, 'clave-segura-finca-2026')).toBe(sample);

    await expect(decryptBackupJson(env, 'clave-incorrecta')).rejects.toThrow();

    const tampered = { ...env, ciphertext: env.ciphertext.slice(0, -4) + 'AAAA' };
    await expect(decryptBackupJson(tampered, 'clave-segura-finca-2026')).rejects.toThrow();
  });

  it('purges partitioned IndexedDB and user-scoped localStorage keys on logout (SEC-12)', async () => {
    const userId = 'usr_phase4_purge_test';
    await switchDatabaseTenant(userId);
    localStorage.setItem(`ag_sync_seq_${userId}`, '42');
    localStorage.setItem(`ag_entitlement_lease_${userId}`, '{"ok":true}');

    expect(await Dexie.exists(`AppGanaderaDB_${userId}`)).toBe(true);

    await purgeUserLocalData(userId);

    expect(await Dexie.exists(`AppGanaderaDB_${userId}`)).toBe(false);
    expect(localStorage.getItem(`ag_sync_seq_${userId}`)).toBeNull();
    expect(localStorage.getItem(`ag_entitlement_lease_${userId}`)).toBeNull();
  });

  it('never calls /api/ai/chat when local-only AI mode is enabled (SEC-17)', async () => {
    localStorage.setItem(AI_LOCAL_ONLY_STORAGE_KEY, '1');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const reply = await AiAssistantService.queryAssistant(
      '¿Cómo mejorar la producción de leche en kikuyo?',
      'auto',
      'all'
    );

    expect(reply.text.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
