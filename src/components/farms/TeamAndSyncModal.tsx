import React, { useEffect, useState, useCallback } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { resolveApiUrl } from '../../services/apiConfig';
import { getNativeAuthHeaders, saveNativeSessionToken } from '../../services/nativeSessionStorage';
import {
  X,
  Users,
  KeyRound,
  AlertTriangle,
  History,
  Copy,
  Check,
  ShieldOff,
  RotateCcw,
  Plus,
  Loader2,
  ClipboardList,
  Smartphone,
} from 'lucide-react';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { useOptionalAuth } from '../../context/AuthContext';
import { useFarmContext } from '../../context/FarmContext';
import { syncEngine } from '../../sync/engine';
import type { Animal, Farm, Lot, Pasture } from '../../types/animal';
import type { PendingReviewRecord, SyncConflictRecord } from '../../types/sync';

interface TeamMemberItem {
  userId: string;
  role: string;
  deviceLabel: string | null;
  fullName: string;
  email: string | null;
  isDeviceAccount: boolean;
  revokedAt: string | null;
  createdAt: string;
}

interface FarmInviteItem {
  id: string;
  codePreview: string;
  role: string;
  maxUses: number;
  usesCount: number;
  expiresAt: string;
}

interface FarmAuditItem {
  id: string;
  actorName: string;
  actorRole: string;
  entityType: string;
  entityId: string;
  actionType: string;
  changedFields: string[];
  summary: Record<string, unknown>;
  createdAt: string;
}

interface TeamAndSyncModalProps {
  isOpen: boolean;
  initialTab?: 'team' | 'join' | 'conflicts' | 'reviews' | 'audit';
  onClose: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  owner: 'Propietario',
  admin: 'Administrador',
  veterinarian: 'Veterinario',
  zootechnician: 'Zootecnista',
  worker: 'Trabajador de campo',
  investor: 'Inversionista',
};

const FIELD_LABELS: Record<string, string> = {
  status: 'Estado del animal',
  birthDate: 'Fecha de nacimiento',
  earTagCode: 'Chapeta / Código',
  electronicId: 'Chip / RFID',
};

export const TeamAndSyncModal: React.FC<TeamAndSyncModalProps> = ({
  isOpen,
  initialTab = 'team',
  onClose,
}) => {
  const authState = useOptionalAuth();
  const { currentFarm, selectedFarmId, farms } = useFarmContext();
  const activeFarmId = selectedFarmId !== 'all' ? selectedFarmId : farms[0]?.id || '';
  const isAuthenticated = Boolean(authState?.isAuthenticated);

  const [tab, setTab] = useState<'team' | 'join' | 'conflicts' | 'reviews' | 'audit'>(initialTab);
  const [members, setMembers] = useState<TeamMemberItem[]>([]);
  const [invites, setInvites] = useState<FarmInviteItem[]>([]);
  const [myRole, setMyRole] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<FarmAuditItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Invite creation
  const [inviteRole, setInviteRole] = useState<'worker' | 'veterinarian' | 'zootechnician' | 'investor' | 'admin'>('worker');
  const [inviteMaxUses, setInviteMaxUses] = useState('1');
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Join by code (no email required)
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [joinDeviceLabel, setJoinDeviceLabel] = useState('');
  const [joinEmail, setJoinEmail] = useState('');
  const [joinSuccessMsg, setJoinSuccessMsg] = useState<string | null>(null);

  const openConflicts = useLiveQuery(
    () => db.syncConflicts.where('status').equals('open').toArray(),
    [],
    [] as SyncConflictRecord[]
  );
  const pendingReviews = useLiveQuery(
    () => db.pendingReviews.where('status').equals('pending').toArray(),
    [],
    [] as PendingReviewRecord[]
  );

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setError(null);
      setJoinSuccessMsg(null);
    }
  }, [isOpen, initialTab]);

  const loadTeamData = useCallback(async () => {
    if (!isAuthenticated || !authState?.apiFetch || !activeFarmId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authState.apiFetch(
        `/api/sync/members?farm_id=${encodeURIComponent(activeFarmId)}`
      );
      const data = await res.json();
      if (res.ok && data.ok) {
        setMembers(data.members || []);
        setInvites(data.invites || []);
        setMyRole(data.myRole || null);
      } else {
        setMembers([]);
        setInvites([]);
      }
    } catch {
      setError('No se pudo consultar el equipo (sin conexión o finca aún no sincronizada).');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, authState, activeFarmId]);

  const loadAuditData = useCallback(async () => {
    if (!isAuthenticated || !authState?.apiFetch || !activeFarmId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authState.apiFetch(
        `/api/sync/audit-log?farm_id=${encodeURIComponent(activeFarmId)}`
      );
      const data = await res.json();
      if (res.ok && data.ok) {
        setAuditLogs(data.logs || []);
      }
    } catch {
      setError('No se pudo cargar la bitácora de auditoría.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, authState, activeFarmId]);

  useEffect(() => {
    if (!isOpen) return;
    if (tab === 'team') void loadTeamData();
    if (tab === 'audit') void loadAuditData();
  }, [isOpen, tab, loadTeamData, loadAuditData]);

  if (!isOpen) return null;

  const canManageTeam = myRole === 'owner' || myRole === 'admin';

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authState?.apiFetch || !activeFarmId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authState.apiFetch('/api/sync/invites', {
        method: 'POST',
        body: JSON.stringify({
          farmId: activeFarmId,
          role: inviteRole,
          maxUses: Math.max(1, Math.min(20, Number.parseInt(inviteMaxUses, 10) || 1)),
          expiresHours: 48,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'No se pudo generar el código.');
      } else {
        setGeneratedCode(data.invite.inviteCode);
        await loadTeamData();
      }
    } catch {
      setError('Error de red generando el código de finca.');
    } finally {
      setLoading(false);
    }
  };

  const handleMemberAction = async (
    targetUserId: string,
    action: 'update_role' | 'revoke' | 'restore',
    role?: string
  ) => {
    if (!authState?.apiFetch || !activeFarmId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authState.apiFetch('/api/sync/members', {
        method: 'POST',
        body: JSON.stringify({ farmId: activeFarmId, targetUserId, action, role }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'No se pudo actualizar el miembro.');
      } else {
        await loadTeamData();
      }
    } catch {
      setError('Error de red al actualizar miembro.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setJoinSuccessMsg(null);
    try {
      const fetcher = authState?.apiFetch || fetch;
      const res = await fetcher(resolveApiUrl('/api/sync/join-code'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getNativeAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          code: joinCode.trim(),
          fullName: joinName.trim(),
          deviceLabel: joinDeviceLabel.trim(),
          email: joinEmail.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Código inválido o vencido.');
      } else {
        if (data.nativeSessionToken) {
          await saveNativeSessionToken(data.nativeSessionToken);
        }
        setJoinSuccessMsg(
          `Conectado a la finca como ${ROLE_LABELS[data.role] || data.role}. Sincronizando datos...`
        );
        await authState?.refreshSession();
        await syncEngine.triggerSync();
      }
    } catch {
      setError('Error de conexión al validar el código.');
    } finally {
      setLoading(false);
    }
  };

  const resolveConflict = async (conflict: SyncConflictRecord, decision: 'keep_local' | 'keep_server') => {
    const valueToApply = decision === 'keep_local' ? conflict.localValue : conflict.serverValue;

    if (conflict.entityType === 'animal') {
      const rec = await db.animals.get(conflict.entityId);
      if (rec) {
        const updated: Animal = {
          ...rec,
          [conflict.field]: valueToApply,
          updatedAt: Date.now(),
          version: (rec.version || 1) + 1,
        };
        await saveEntityWithOutbox(db.animals, 'animal', 'update', updated, { forceResolution: true });
      }
    } else if (conflict.entityType === 'farm') {
      const rec = await db.farms.get(conflict.entityId);
      if (rec) {
        const updated: Farm = { ...rec, [conflict.field]: valueToApply, updatedAt: Date.now() };
        await saveEntityWithOutbox(db.farms, 'farm', 'update', updated, { forceResolution: true });
      }
    } else if (conflict.entityType === 'lot') {
      const rec = await db.lots.get(conflict.entityId);
      if (rec) {
        const updated: Lot = { ...rec, [conflict.field]: valueToApply, updatedAt: Date.now() };
        await saveEntityWithOutbox(db.lots, 'lot', 'update', updated, { forceResolution: true });
      }
    } else if (conflict.entityType === 'pasture') {
      const rec = await db.pastures.get(conflict.entityId);
      if (rec) {
        const updated: Pasture = { ...rec, [conflict.field]: valueToApply, updatedAt: Date.now() };
        await saveEntityWithOutbox(db.pastures, 'pasture', 'update', updated, { forceResolution: true });
      }
    }

    await db.syncConflicts.update(conflict.id, {
      status: 'resolved',
      resolvedAt: Date.now(),
      resolution: decision,
    });
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Equipo, Sincronización y Conflictos"
        className="bg-[#FFFDF9] rounded-[20px] max-w-3xl w-full shadow-2xl border border-[#E8E0D0] overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#0F3D36] text-[#FFFDF9] flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Users className="w-5 h-5 text-[#C5D9A3]" />
            <div>
              <h2 className="font-display text-lg font-bold">Equipo, Códigos y Sincronización</h2>
              <p className="text-[11px] text-[#B8CEC4]">
                {currentFarm?.name || 'Finca activa'} · Acceso por código sin correo, conflictos y auditoría
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-[#C9DDD3] hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 pb-2 bg-[#FAF6EF] border-b border-[#E8E0D0] flex flex-wrap gap-2 text-xs">
          {[
            { id: 'team', label: 'Equipo e Invitaciones', icon: Users },
            { id: 'join', label: 'Unirme con Código', icon: KeyRound },
            {
              id: 'conflicts',
              label: `Conflictos (${openConflicts.length})`,
              icon: AlertTriangle,
            },
            {
              id: 'reviews',
              label: `Pendientes (${pendingReviews.length})`,
              icon: ClipboardList,
            },
            { id: 'audit', label: 'Auditoría', icon: History },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] font-semibold transition-colors ${
                  active
                    ? 'bg-[#C5D9A3] text-[#173B33]'
                    : 'bg-[#FFFDF9] text-[#6B7A74] border border-[#E8E0D0] hover:text-[#173B33]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4 text-xs">
          {error && (
            <div className="p-3 bg-[#FBE4DF] border border-[#F2C0B6] rounded-[12px] text-[#9B3321] font-semibold">
              {error}
            </div>
          )}

          {loading && (
            <div className="flex items-center gap-2 text-[#6B7A74] font-medium">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Cargando información...</span>
            </div>
          )}

          {/* TAB 1: TEAM & INVITES */}
          {tab === 'team' && (
            <div className="space-y-4">
              {!isAuthenticated ? (
                <div className="p-4 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[14px] text-[#173B33]">
                  Inicia sesión (o únete con un código de finca en la pestaña{' '}
                  <strong>Unirme con Código</strong>) para invitar veterinarios, mayordomos o vincular otros dispositivos.
                </div>
              ) : (
                <>
                  {canManageTeam && (
                    <form
                      onSubmit={handleCreateInvite}
                      className="p-4 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[14px] space-y-3"
                    >
                      <div className="font-bold text-[#173B33] flex items-center gap-2">
                        <Plus className="w-4 h-4 text-[#2F5D3A]" />
                        <span>Generar código de invitación (no requiere correo del colaborador)</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                        <div>
                          <label className="block font-semibold text-[#173B33] mb-1">Rol asignado</label>
                          <select
                            value={inviteRole}
                            onChange={(e) => setInviteRole(e.target.value as any)}
                            className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                          >
                            <option value="worker">Trabajador de campo</option>
                            <option value="veterinarian">Médico Veterinario (sin finanzas)</option>
                            <option value="zootechnician">Zootecnista</option>
                            <option value="investor">Inversionista (solo lectura)</option>
                            {myRole === 'owner' && <option value="admin">Administrador</option>}
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-[#173B33] mb-1">Dispositivos / usos</label>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={inviteMaxUses}
                            onChange={(e) => setInviteMaxUses(e.target.value)}
                            className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={loading}
                          className="h-9 px-4 bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] font-semibold rounded-[10px]"
                        >
                          Crear código 48h
                        </button>
                      </div>

                      {generatedCode && (
                        <div className="p-3 bg-[#EEF4E3] border border-[#9BB677] rounded-[12px] flex items-center justify-between gap-3">
                          <div>
                            <p className="text-[11px] font-semibold text-[#2F5D3A]">
                              Comparte este código (vigente 48h):
                            </p>
                            <p className="text-base font-semibold tracking-wider text-[#173B33]">
                              {generatedCode}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(generatedCode);
                              setCopiedCode(true);
                              setTimeout(() => setCopiedCode(false), 2000);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-[#0F3D36] text-[#FFFDF9] font-semibold"
                          >
                            {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedCode ? 'Copiado' : 'Copiar'}</span>
                          </button>
                        </div>
                      )}
                    </form>
                  )}

                  {invites.length > 0 && (
                    <div className="space-y-1.5">
                      <h4 className="font-bold text-[#173B33]">Invitaciones activas</h4>
                      <div className="flex flex-wrap gap-2">
                        {invites.map((inv) => (
                          <div
                            key={inv.id}
                            className="px-3 py-1.5 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] text-[11px]"
                          >
                            <span className="font-bold text-[#173B33]">{inv.codePreview}</span> ·{' '}
                            {ROLE_LABELS[inv.role] || inv.role} · Usos {inv.usesCount}/{inv.maxUses}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <h4 className="font-bold text-[#173B33]">Miembros y dispositivos vinculados</h4>
                    {members.length === 0 ? (
                      <p className="text-[#6B7A74]">
                        Sincroniza tu finca en la nube para ver miembros y permisos.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E8E0D0] border border-[#E8E0D0] rounded-[14px] overflow-hidden">
                        {members.map((m) => (
                          <div
                            key={m.userId}
                            className="p-3 bg-[#FFFDF9] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div>
                              <div className="flex items-center gap-2 font-bold text-[#173B33]">
                                <span>{m.fullName}</span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#EEF4E3] text-[#2F5D3A]">
                                  {ROLE_LABELS[m.role] || m.role}
                                </span>
                                {m.isDeviceAccount && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-[#FAF6EF] text-[#6B7A74] border border-[#E8E0D0]">
                                    <Smartphone className="w-3 h-3" />
                                    {m.deviceLabel || 'Sin correo'}
                                  </span>
                                )}
                                {m.revokedAt && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#FBE4DF] text-[#9B3321]">
                                    Revocado
                                  </span>
                                )}
                              </div>
                              {m.email && <p className="text-[11px] text-[#6B7A74]">{m.email}</p>}
                            </div>

                            {canManageTeam && m.role !== 'owner' && (
                              <div className="flex items-center gap-2">
                                {!m.revokedAt ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleMemberAction(m.userId, 'revoke')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] border border-[#F2C0B6] text-[#9B3321] hover:bg-[#FBE4DF] font-semibold"
                                  >
                                    <ShieldOff className="w-3 h-3" />
                                    <span>Revocar acceso</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleMemberAction(m.userId, 'restore')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[8px] border border-[#9BB677] text-[#2F5D3A] hover:bg-[#EEF4E3] font-semibold"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Restaurar</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: JOIN BY CODE (NO EMAIL REQUIRED) */}
          {tab === 'join' && (
            <form onSubmit={handleJoinWithCode} className="space-y-3 max-w-md">
              <p className="text-[#6B7A74]">
                Ingresa el código entregado por el propietario o administrador de la finca. No necesitas correo electrónico.
              </p>
              {joinSuccessMsg && (
                <div className="p-3 bg-[#EEF4E3] border border-[#9BB677] rounded-[12px] text-[#2F5D3A] font-semibold">
                  {joinSuccessMsg}
                </div>
              )}
              <div>
                <label className="block font-semibold text-[#173B33] mb-1">Código de finca *</label>
                <input
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="MM-XXXX-XXXX"
                  className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] font-bold tracking-wider"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#173B33] mb-1">Tu nombre *</label>
                <input
                  type="text"
                  required
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="Ej: Carlos Mendoza"
                  className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#173B33] mb-1">Nombre del celular / equipo *</label>
                <input
                  type="text"
                  required
                  value={joinDeviceLabel}
                  onChange={(e) => setJoinDeviceLabel(e.target.value)}
                  placeholder="Ej: Samsung A14 Potrero"
                  className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#173B33] mb-1">Correo electrónico (opcional)</label>
                <input
                  type="email"
                  value={joinEmail}
                  onChange={(e) => setJoinEmail(e.target.value)}
                  placeholder="Opcional"
                  className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] font-semibold"
              >
                Unirme a la finca
              </button>
            </form>
          )}

          {/* TAB 3: CRITICAL-FIELD CONFLICTS */}
          {tab === 'conflicts' && (
            <div className="space-y-3">
              {openConflicts.length === 0 ? (
                <p className="text-[#6B7A74]">
                  No hay conflictos pendientes en campos críticos (estado, nacimiento, chapeta o chip).
                </p>
              ) : (
                openConflicts.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 bg-[#FAF6EF] border border-[#F2C0B6] rounded-[14px] space-y-2"
                  >
                    <div className="flex items-center justify-between font-bold text-[#173B33]">
                      <span>
                        {c.entityType.toUpperCase()} · {FIELD_LABELS[c.field] || c.field}
                      </span>
                      <span className="text-[11px] text-[#6B7A74]">ID: {c.entityId}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-2.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]">
                        <span className="text-[10px] uppercase font-bold text-[#6B7A74]">Tu cambio local</span>
                        <p className="font-bold text-[#173B33] mt-0.5">{String(c.localValue ?? '—')}</p>
                        <button
                          type="button"
                          onClick={() => void resolveConflict(c, 'keep_local')}
                          className="mt-2 px-3 py-1 rounded-[8px] bg-[#C8602F] text-[#FFFDF9] font-semibold"
                        >
                          Usar valor local
                        </button>
                      </div>
                      <div className="p-2.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]">
                        <span className="text-[10px] uppercase font-bold text-[#6B7A74]">Valor actual en la nube</span>
                        <p className="font-bold text-[#173B33] mt-0.5">{String(c.serverValue ?? '—')}</p>
                        <button
                          type="button"
                          onClick={() => void resolveConflict(c, 'keep_server')}
                          className="mt-2 px-3 py-1 rounded-[8px] bg-[#0F3D36] text-[#FFFDF9] font-semibold"
                        >
                          Mantener nube
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: PENDING RBAC REVIEWS */}
          {tab === 'reviews' && (
            <div className="space-y-3">
              {pendingReviews.length === 0 ? (
                <p className="text-[#6B7A74]">No hay cambios rechazados por permisos o reglas de integridad.</p>
              ) : (
                pendingReviews.map((r) => (
                  <div
                    key={r.id}
                    className="p-3 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[12px] flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-bold text-[#173B33]">
                        {r.entityType} · {r.actionType} ({r.entityId})
                      </p>
                      <p className="text-[11px] text-[#9B3321]">{r.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void db.pendingReviews.update(r.id, { status: 'dismissed' })}
                      className="px-3 py-1 rounded-[8px] border border-[#E8E0D0] bg-[#FFFDF9] text-[#6B7A74] font-semibold"
                    >
                      Archivar
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 5: AUDIT TRAIL (TASK-112) */}
          {tab === 'audit' && (
            <div className="space-y-2">
              {!isAuthenticated ? (
                <p className="text-[#6B7A74]">Inicia sesión como propietario o administrador para ver la auditoría.</p>
              ) : auditLogs.length === 0 ? (
                <p className="text-[#6B7A74]">No hay registros de auditoría sincronizados para esta finca.</p>
              ) : (
                <div className="divide-y divide-[#E8E0D0] border border-[#E8E0D0] rounded-[14px] overflow-hidden">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="p-3 bg-[#FFFDF9] flex items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#173B33]">
                          {log.actorName} ({ROLE_LABELS[log.actorRole] || log.actorRole}) ·{' '}
                          <span className="uppercase text-[#2F5D3A]">{log.actionType}</span> {log.entityType}
                        </p>
                        <p className="text-[11px] text-[#6B7A74]">
                          ID: {log.entityId}
                          {log.changedFields.length > 0 ? ` · Campos: ${log.changedFields.join(', ')}` : ''}
                        </p>
                      </div>
                      <span className="text-[11px] text-[#6B7A74] shrink-0">
                        {new Date(log.createdAt).toLocaleString('es-CO')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
