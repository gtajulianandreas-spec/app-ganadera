import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users,
  ShieldCheck,
  Activity,
  Database,
  RefreshCw,
  Search,
  LogOut,
  UserCheck,
  UserX,
  CheckCircle2,
  Clock,
  CreditCard,
  Save
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useOptionalEntitlement } from '../../context/EntitlementContext';
import type { BillingConfigDTO, BillingPlanDTO } from '../../services/billingService';
import { PageHeader, KpiStrip, Card, Badge, Button } from '../ui';

interface AdminStats {
  totalUsers: number;
  verifiedUsers: number;
  googleUsers: number;
  recentSignups24h: number;
  activeSessions: number;
  totalFarms: number;
  totalEntities: number;
}

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  status: string;
  createdAt: string;
  lastLoginAt: string | null;
  providers: string[];
  activeSessions: number;
}

interface AuditLogRow {
  id: string;
  eventType: string;
  email: string | null;
  createdAt: string;
  metadata: Record<string, unknown>;
}

export const AdminPanelView: React.FC = () => {
  const { apiFetch, user } = useAuth();
  const entitlementCtx = useOptionalEntitlement();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [billingCfg, setBillingCfg] = useState<BillingConfigDTO | null>(null);
  const [billingPlans, setBillingPlans] = useState<BillingPlanDTO[]>([]);
  const [savingBilling, setSavingBilling] = useState(false);
  const [billingMsg, setBillingMsg] = useState<string | null>(null);

  const loadBillingCatalog = useCallback(async () => {
    try {
      const res = await apiFetch('/api/billing/catalog');
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setBillingCfg(data.config);
        setBillingPlans(data.plans || []);
      }
    } catch {
      // ignore catalog load failure
    }
  }, [apiFetch]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/overview');
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || 'No se pudo cargar el panel de administración.');
        return;
      }
      setStats(data.stats);
      setUsers(data.users || []);
      setAuditLogs(data.auditLogs || []);
    } catch {
      setError('Sin conexión al servidor de administración.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadOverview();
    void loadBillingCatalog();
  }, [loadOverview, loadBillingCatalog]);

  const handleSaveBillingCatalog = async () => {
    if (!billingCfg) return;
    setSavingBilling(true);
    setBillingMsg(null);
    try {
      const res = await apiFetch('/api/billing/admin-catalog', {
        method: 'POST',
        body: JSON.stringify({
          promoActive: billingCfg.promoActive,
          promoEndsAt: billingCfg.promoEndsAt,
          enforceReadOnly: billingCfg.enforceReadOnly,
          offlineGraceDays: billingCfg.offlineGraceDays,
          plans: billingPlans.map((p) => ({
            planId: p.planId,
            priceCop: p.priceCop,
            priceUsdCents: p.priceUsdCents,
            aiMonthlyLimit: p.aiMonthlyLimit,
            active: p.active,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setBillingMsg(data.error || 'No se pudo guardar el catálogo.');
        return;
      }
      setBillingCfg(data.config);
      setBillingPlans(data.plans || []);
      await entitlementCtx?.refreshCatalogAndEntitlement();
      setBillingMsg('Precios, promoción y reglas de licencia actualizados en PostgreSQL.');
    } catch {
      setBillingMsg('Error de red al guardar el catálogo.');
    } finally {
      setSavingBilling(false);
    }
  };

  const handleUserAction = async (
    userId: string,
    operation: 'revoke_sessions' | 'suspend' | 'activate' | 'verify_email'
  ) => {
    setBusyUserId(userId);
    try {
      const res = await apiFetch('/api/admin/user-action', {
        method: 'POST',
        body: JSON.stringify({ userId, operation }),
      });
      if (res.ok) {
        await loadOverview();
      }
    } finally {
      setBusyUserId(null);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.status.toLowerCase().includes(q)
    );
  }, [users, search]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Panel de administración"
        subtitle={`Acceso exclusivo (${user?.email}) · Usuarios, sesiones y auditoría del sistema`}
        actions={
          <Button
            variant="secondary"
            size="md"
            onClick={() => void loadOverview()}
            disabled={loading}
            leftIcon={<RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />}
          >
            Actualizar
          </Button>
        }
      />

      {error && (
        <div className="p-4 rounded-[16px] bg-[#FBE4DF] border border-[#F2C0B6] text-xs font-semibold text-[#9B3321]">
          {error}
        </div>
      )}

      <KpiStrip
        items={[
          {
            label: 'Usuarios registrados',
            value: stats ? stats.totalUsers : '—',
            subtext: stats ? `+${stats.recentSignups24h} últimas 24h` : undefined,
            icon: <Users className="w-5 h-5" strokeWidth={1.6} />,
          },
          {
            label: 'Cuentas verificadas',
            value: stats ? stats.verifiedUsers : '—',
            subtext: stats ? `${stats.googleUsers} con Google` : undefined,
            icon: <ShieldCheck className="w-5 h-5" strokeWidth={1.6} />,
          },
          {
            label: 'Sesiones activas',
            value: stats ? stats.activeSessions : '—',
            icon: <Activity className="w-5 h-5" strokeWidth={1.6} />,
          },
          {
            label: 'Fincas / Registros nube',
            value: stats ? `${stats.totalFarms} / ${stats.totalEntities}` : '—',
            icon: <Database className="w-5 h-5" strokeWidth={1.6} />,
          },
        ]}
      />

      {/* Users Table */}
      <Card padding="none" className="overflow-hidden">
        <div className="p-4 border-b border-[#E8E0D0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#173B33]">Directorio de usuarios</h2>
            <p className="text-xs text-[#6B7A74]">
              {filteredUsers.length} usuarios mostrados
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#6B7A74] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por correo o nombre..."
              className="w-full h-9 pl-9 pr-3 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] text-xs text-[#173B33]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#F1EADB] border-b border-[#E8E0D0] text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6B7A74]">
              <tr>
                <th className="py-3 px-4">Usuario</th>
                <th className="py-3 px-3">Método</th>
                <th className="py-3 px-3">Estado</th>
                <th className="py-3 px-3 text-center">Sesiones</th>
                <th className="py-3 px-3">Último acceso</th>
                <th className="py-3 px-4 text-right">Herramientas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D0]/70">
              {filteredUsers.map((u) => {
                const isSelf = u.email.toLowerCase() === user?.email?.toLowerCase();
                return (
                  <tr key={u.id} className="hover:bg-[#F7F2E7] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#173B33]">{u.fullName}</div>
                      <div className="text-xs text-[#6B7A74] font-mono">{u.email}</div>
                    </td>
                    <td className="py-3 px-3 text-xs text-[#173B33]">
                      {u.providers.join(', ') || 'correo'}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={u.status === 'active' ? 'success' : 'danger'}>
                          {u.status === 'active' ? 'Activo' : 'Suspendido'}
                        </Badge>
                        {!u.emailVerified && <Badge variant="warning">Sin verificar</Badge>}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center font-semibold tabular-nums text-[#173B33]">
                      {u.activeSessions}
                    </td>
                    <td className="py-3 px-3 text-xs text-[#6B7A74] whitespace-nowrap">
                      {u.lastLoginAt
                        ? new Date(u.lastLoginAt).toLocaleString('es-CO', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : 'Nunca'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {!u.emailVerified && (
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => handleUserAction(u.id, 'verify_email')}
                            title="Verificar correo manualmente"
                            className="p-1.5 rounded-lg border border-[#E8E0D0] bg-[#FFFDF9] hover:bg-[#EEF4E3] text-[#2F5D3A]"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {u.activeSessions > 0 && (
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => handleUserAction(u.id, 'revoke_sessions')}
                            title="Cerrar todas sus sesiones"
                            className="p-1.5 rounded-lg border border-[#E8E0D0] bg-[#FFFDF9] hover:bg-[#FAF6EF] text-[#173B33]"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!isSelf && (
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() =>
                              handleUserAction(u.id, u.status === 'active' ? 'suspend' : 'activate')
                            }
                            title={u.status === 'active' ? 'Suspender usuario' : 'Reactivar usuario'}
                            className="p-1.5 rounded-lg border border-[#E8E0D0] bg-[#FFFDF9] hover:bg-[#FBE4DF] text-[#9B3321]"
                          >
                            {u.status === 'active' ? (
                              <UserX className="w-3.5 h-3.5" />
                            ) : (
                              <UserCheck className="w-3.5 h-3.5 text-[#2F5D3A]" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Configurable Pricing, Promo & License Controls */}
      {billingCfg && (
        <Card padding="none" className="overflow-hidden">
          <div className="p-4 border-b border-[#E8E0D0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#486859]" />
              <div>
                <h2 className="text-sm font-bold text-[#173B33]">
                  Precios, Acceso Promocional y Licencias (Configurable)
                </h2>
                <p className="text-[11px] text-[#6B7A74]">
                  Ajusta tarifas COP/USD, límite mensual IA y reglas de solo lectura en tiempo real
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              disabled={savingBilling}
              onClick={() => void handleSaveBillingCatalog()}
              leftIcon={<Save className="w-3.5 h-3.5" />}
            >
              {savingBilling ? 'Guardando...' : 'Guardar catálogo'}
            </Button>
          </div>

          <div className="p-4 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[#E8E0D0] bg-[#FAF6EF] cursor-pointer">
                <span className="font-semibold text-[#173B33]">Acceso promocional gratuito</span>
                <input
                  type="checkbox"
                  checked={billingCfg.promoActive}
                  onChange={(e) => setBillingCfg({ ...billingCfg, promoActive: e.target.checked })}
                  className="rounded border-[#E8E0D0] text-[#0F3D36]"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[#E8E0D0] bg-[#FAF6EF] cursor-pointer">
                <span className="font-semibold text-[#173B33]">Exigir modo solo lectura</span>
                <input
                  type="checkbox"
                  checked={billingCfg.enforceReadOnly}
                  onChange={(e) =>
                    setBillingCfg({ ...billingCfg, enforceReadOnly: e.target.checked })
                  }
                  className="rounded border-[#E8E0D0] text-[#0F3D36]"
                />
              </label>

              <div className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[#E8E0D0] bg-[#FAF6EF]">
                <span className="font-semibold text-[#173B33]">Días de gracia offline</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={billingCfg.offlineGraceDays}
                  onChange={(e) =>
                    setBillingCfg({
                      ...billingCfg,
                      offlineGraceDays: Math.max(1, Number(e.target.value) || 7),
                    })
                  }
                  className="w-16 h-8 px-2 rounded-lg border border-[#E8E0D0] bg-[#FFFDF9] text-right font-bold text-[#173B33]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F1EADB] text-[10px] font-semibold uppercase tracking-wider text-[#6B7A74]">
                  <tr>
                    <th className="py-2 px-3">Plan</th>
                    <th className="py-2 px-3">Precio COP</th>
                    <th className="py-2 px-3">Precio USD (centavos)</th>
                    <th className="py-2 px-3">Consultas IA / mes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E0D0]/70">
                  {billingPlans.map((plan, idx) => (
                    <tr key={plan.planId}>
                      <td className="py-2 px-3 font-semibold text-[#173B33]">
                        {plan.name} <span className="text-[10px] text-[#6B7A74]">({plan.planId})</span>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          value={plan.priceCop}
                          onChange={(e) => {
                            const next = [...billingPlans];
                            next[idx] = { ...plan, priceCop: Math.max(0, Number(e.target.value) || 0) };
                            setBillingPlans(next);
                          }}
                          className="w-28 h-8 px-2 rounded-lg border border-[#E8E0D0] bg-[#FFFDF9] tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          value={plan.priceUsdCents}
                          onChange={(e) => {
                            const next = [...billingPlans];
                            next[idx] = {
                              ...plan,
                              priceUsdCents: Math.max(0, Number(e.target.value) || 0),
                            };
                            setBillingPlans(next);
                          }}
                          className="w-24 h-8 px-2 rounded-lg border border-[#E8E0D0] bg-[#FFFDF9] tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          value={plan.aiMonthlyLimit}
                          onChange={(e) => {
                            const next = [...billingPlans];
                            next[idx] = {
                              ...plan,
                              aiMonthlyLimit: Math.max(0, Number(e.target.value) || 0),
                            };
                            setBillingPlans(next);
                          }}
                          className="w-20 h-8 px-2 rounded-lg border border-[#E8E0D0] bg-[#FFFDF9] tabular-nums"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {billingMsg && (
              <div className="p-2.5 rounded-xl bg-[#EEF4E3] border border-[#D5E4BD] text-[#173B33] font-semibold">
                {billingMsg}
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Recent Security & System Audit Logs */}
      <Card padding="none" className="overflow-hidden">
        <div className="p-4 border-b border-[#E8E0D0] flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#486859]" />
          <h2 className="text-sm font-bold text-[#173B33]">Registro reciente de eventos (últimos 30)</h2>
        </div>
        <div className="divide-y divide-[#E8E0D0]/70 max-h-72 overflow-y-auto text-xs">
          {auditLogs.map((log) => (
            <div key={log.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="font-mono font-semibold text-[#173B33]">{log.eventType}</span>
                {log.email && <span className="text-[#6B7A74] ml-2">· {log.email}</span>}
              </div>
              <span className="text-[#6B7A74] whitespace-nowrap shrink-0">
                {new Date(log.createdAt).toLocaleString('es-CO', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};
