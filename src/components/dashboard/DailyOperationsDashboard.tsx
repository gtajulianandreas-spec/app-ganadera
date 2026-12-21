import React, { useMemo } from 'react';
import {
  Plus,
  Milk,
  Scale,
  Sprout,
  Layers,
  Radio,
  AlertTriangle,
  ArrowRight,
  PawPrint,
  DollarSign,
  Database,
  CheckCircle2,
  GitBranch,
  Zap,
} from 'lucide-react';
import type { Animal, Farm, Lot, Pasture } from '../../types/animal';
import type { MilkingRecord, WeightRecord, HealthRecord } from '../../types/production';
import type { ReproductionEvent } from '../../types/reproduction';
import type { FinancialRecord } from '../../types/finance';
import type { UserRole } from '../../types/userRole';
import { USER_ROLES } from '../../types/userRole';
import type { SmartAlertItem } from '../alerts/SmartAlertsModal';
import type { AppTab } from '../layout/Sidebar';
import { computeDailyHerdMilkTotals } from '../../services/productionAnalytics';
import {
  canRoleViewFinances,
  resolveFarmProfileCapabilities,
} from '../../services/farmProfileService';
import { evaluatePastureRotationStatus, hectaresToFanegadas } from '../../services/pastureEngine';

const fmtCurrency = (v: number, currency: string) =>
  `${currency} ${Math.round(v).toLocaleString('es-CO')}`;

interface DailyOperationsDashboardProps {
  farm?: Farm;
  isGlobal: boolean;
  currentRole: UserRole;
  animals: Animal[];
  lots: Lot[];
  pastures: Pasture[];
  milkingRecords: MilkingRecord[];
  weightRecords: WeightRecord[];
  reproEvents: ReproductionEvent[];
  healthRecords: HealthRecord[];
  financialRecords: FinancialRecord[];
  smartAlerts: SmartAlertItem[];
  onNavigateTab: (tab: AppTab) => void;
  onOpenCreateAnimal: () => void;
  onOpenBulk: () => void;
  onOpenScanner: () => void;
  onOpenBackup: () => void;
  onOpenAlerts: () => void;
}

export const DailyOperationsDashboard: React.FC<DailyOperationsDashboardProps> = ({
  farm,
  isGlobal,
  currentRole,
  animals,
  lots,
  pastures,
  milkingRecords,
  weightRecords,
  reproEvents,
  healthRecords,
  financialRecords,
  smartAlerts,
  onNavigateTab,
  onOpenCreateAnimal,
  onOpenBulk,
  onOpenScanner,
  onOpenBackup,
  onOpenAlerts,
}) => {
  const todayStr = new Date().toISOString().split('T')[0];
  const todayLabel = new Date().toLocaleDateString('es-CO', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const farmProfile = resolveFarmProfileCapabilities(farm);
  const showFinance = canRoleViewFinances(currentRole);
  const currency = farm?.currency || 'COP';

  const metrics = useMemo(() => {
    const activeAnimals = animals.filter(a => a.status === 'active');
    const cowsInMilk = activeAnimals.filter(a => a.lactationStatus === 'lactante_hato').length;
    const dryOrPrepartum = activeAnimals.filter(
      a => a.lactationStatus === 'seca_horra' || a.lactationStatus === 'preparto'
    ).length;
    const pregnantCount = activeAnimals.filter(
      a => a.reproductiveStatus === 'prenada_confirmada'
    ).length;

    const sevenDaysAgo = (() => {
      const d = new Date(`${todayStr}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 6);
      return d.toISOString().split('T')[0];
    })();

    const dailyMilkTotals = computeDailyHerdMilkTotals(milkingRecords);
    const milkToday = dailyMilkTotals
      .filter(d => d.date === todayStr)
      .reduce((sum, d) => sum + d.marketableLiters, 0);
    const milk7d = dailyMilkTotals
      .filter(d => d.date >= sevenDaysAgo && d.date <= todayStr)
      .reduce((sum, d) => sum + d.marketableLiters, 0);

    const weighedAnimals = activeAnimals.filter(a => (a.currentWeightKg || 0) > 0);
    const avgWeight =
      weighedAnimals.length > 0
        ? weighedAnimals.reduce((s, a) => s + (a.currentWeightKg || 0), 0) / weighedAnimals.length
        : 0;

    const validAdgs = weightRecords.filter(w => typeof w.averageDailyGainKg === 'number' && w.averageDailyGainKg > 0);
    const avgAdg =
      validAdgs.length > 0
        ? validAdgs.slice(0, 20).reduce((s, w) => s + (w.averageDailyGainKg || 0), 0) /
          Math.min(20, validAdgs.length)
        : 0;

    let occupiedPastures = 0;
    let readyPastures = 0;
    let overduePastures = 0;
    let totalPastureHa = 0;
    for (const p of pastures) {
      totalPastureHa += p.areaHectares || 0;
      const st = evaluatePastureRotationStatus(p, todayStr);
      if (st.state === 'occupied_overdue') {
        occupiedPastures += 1;
        overduePastures += 1;
      } else if (st.state === 'occupied_ok') {
        occupiedPastures += 1;
      } else if (st.state === 'ready_to_graze') {
        readyPastures += 1;
      }
    }

    const monthPrefix = todayStr.slice(0, 7);
    const monthTx = financialRecords.filter(f => f.date.startsWith(monthPrefix));
    const monthIncome = monthTx
      .filter(f => f.type === 'income' && f.accountingStatus !== 'accrued')
      .reduce((s, f) => s + f.amount, 0);
    const monthExpense = monthTx
      .filter(f => f.type === 'expense' && f.accountingStatus !== 'accrued')
      .reduce((s, f) => s + f.amount, 0);

    const activeWithdrawals = healthRecords.filter(
      h => (h.safeMilkDate && h.safeMilkDate >= todayStr) || (h.safeMeatDate && h.safeMeatDate >= todayStr)
    ).length;

    const openPregnancies = reproEvents.filter(
      r => r.eventType === 'pregnancy_check' && r.pregnancyResult === 'pregnant'
    ).length;

    return {
      activeCount: activeAnimals.length,
      cowsInMilk,
      dryOrPrepartum,
      pregnantCount,
      openPregnancies,
      milkToday: Number(milkToday.toFixed(1)),
      milk7d: Number(milk7d.toFixed(1)),
      avgWeight: Math.round(avgWeight),
      avgAdg: Number(avgAdg.toFixed(2)),
      occupiedPastures,
      readyPastures,
      overduePastures,
      totalPastureHa: Number(totalPastureHa.toFixed(1)),
      monthNetCash: monthIncome - monthExpense,
      monthIncome,
      monthExpense,
      activeWithdrawals,
    };
  }, [animals, pastures, milkingRecords, weightRecords, financialRecords, healthRecords, reproEvents, todayStr]);

  const priorityAlerts = smartAlerts.slice(0, 5);

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#6B7A74]">
            <span>Panel operativo diario</span>
            <span>·</span>
            <span className="capitalize">{todayLabel}</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-medium text-[#173B33] mt-1">
            {isGlobal ? 'Consolidado de todas tus fincas' : farm?.name || 'Mi hacienda ganadera'}
          </h2>
          <p className="text-xs text-[#6B7A74] mt-0.5">
            {farm
              ? `${farmProfile.purposeLabel} · Modalidad ${farmProfile.modalityLabel} · `
              : ''}
            Perfil activo: <span className="font-medium text-[#173B33]">{USER_ROLES[currentRole].title}</span>
          </p>
        </div>

        {/* 1-tap Field Shortcuts */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenCreateAnimal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] text-xs font-medium transition-colors"
          >
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            <span>Nuevo animal</span>
          </button>

          {farmProfile.showMilk && (
            <button
              type="button"
              onClick={() => onNavigateTab('milking')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] text-[#173B33] text-xs font-medium transition-colors"
            >
              <Milk className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
              <span>Ordeño</span>
            </button>
          )}

          {farmProfile.showBeef && (
            <button
              type="button"
              onClick={() => onNavigateTab('weights')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] text-[#173B33] text-xs font-medium transition-colors"
            >
              <Scale className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
              <span>Pesaje</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateTab('pastures')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] text-[#173B33] text-xs font-medium transition-colors"
          >
            <Sprout className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            <span>Potreros</span>
          </button>

          <button
            type="button"
            onClick={onOpenBulk}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] text-[#173B33] text-xs font-medium transition-colors"
          >
            <Layers className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            <span>Por lote</span>
          </button>

          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] text-[#173B33] text-xs font-medium transition-colors"
          >
            <Radio className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            <span>Chip / QR</span>
          </button>
        </div>
      </div>

      {/* Role + System-Adapted KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('animals')}
          className="text-left bg-[#FFFDF9] border border-[#E8E0D0] hover:border-[#0F3D36]/40 rounded-2xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#6B7A74]">
            <span>Hato activo</span>
            <PawPrint className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
          </div>
          <p className="font-display text-2xl font-medium text-[#173B33] mt-1 tabular-nums">
            {metrics.activeCount} cabezas
          </p>
          <p className="text-[11px] text-[#6B7A74] mt-1">
            {lots.length} lotes · {metrics.pregnantCount} preñadas · {metrics.dryOrPrepartum} horras/preparto
          </p>
        </button>

        {farmProfile.showMilk && (
          <button
            type="button"
            onClick={() => onNavigateTab('milking')}
            className="text-left bg-[#FFFDF9] border border-[#E8E0D0] hover:border-[#0F3D36]/40 rounded-2xl p-4 transition-colors"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#6B7A74]">
              <span>Producción de leche</span>
              <Milk className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            </div>
            <p className="font-display text-2xl font-medium text-[#173B33] mt-1 tabular-nums">
              {metrics.milkToday} L hoy
            </p>
            <p className="text-[11px] text-[#6B7A74] mt-1 tabular-nums">
              Últimos 7d: {metrics.milk7d} L · {metrics.cowsInMilk} vacas en hato
            </p>
          </button>
        )}

        {farmProfile.showBeef && (
          <button
            type="button"
            onClick={() => onNavigateTab('weights')}
            className="text-left bg-[#FFFDF9] border border-[#E8E0D0] hover:border-[#0F3D36]/40 rounded-2xl p-4 transition-colors"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#6B7A74]">
              <span>Ceba y pesajes</span>
              <Scale className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            </div>
            <p className="font-display text-2xl font-medium text-[#173B33] mt-1 tabular-nums">
              {metrics.avgWeight} kg prom.
            </p>
            <p className="text-[11px] text-[#6B7A74] mt-1 tabular-nums">
              GDP reciente: {metrics.avgAdg} kg/día
            </p>
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigateTab('pastures')}
          className="text-left bg-[#FFFDF9] border border-[#E8E0D0] hover:border-[#0F3D36]/40 rounded-2xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#6B7A74]">
            <span>Praderas y rotaciones</span>
            <Zap className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
          </div>
          <p className="font-display text-2xl font-medium text-[#173B33] mt-1 tabular-nums">
            {metrics.occupiedPastures} ocup. / {metrics.readyPastures} listos
          </p>
          <p className="text-[11px] text-[#6B7A74] mt-1 tabular-nums">
            {metrics.totalPastureHa} ha ({hectaresToFanegadas(metrics.totalPastureHa)} fg)
            {metrics.overduePastures > 0 ? ` · ${metrics.overduePastures} vencidos` : ''}
          </p>
        </button>

        {showFinance && (
          <button
            type="button"
            onClick={() => onNavigateTab('finance')}
            className="text-left bg-[#FFFDF9] border border-[#E8E0D0] hover:border-[#0F3D36]/40 rounded-2xl p-4 transition-colors"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#6B7A74]">
              <span>Flujo de caja efectivo (mes)</span>
              <DollarSign className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            </div>
            <p
              className={`font-display text-2xl font-medium mt-1 tabular-nums ${
                metrics.monthNetCash >= 0 ? 'text-[#2F5D3A]' : 'text-[#9B3321]'
              }`}
            >
              {fmtCurrency(metrics.monthNetCash, currency)}
            </p>
            <p className="text-[11px] text-[#6B7A74] mt-1 tabular-nums">
              Ing: {fmtCurrency(metrics.monthIncome, currency)} · Egr:{' '}
              {fmtCurrency(metrics.monthExpense, currency)}
            </p>
          </button>
        )}
      </div>

      {/* Priority Attention + Quick Modules */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[20px] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[#173B33] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#C8602F]" />
              <span>Atención prioritaria para hoy</span>
            </h3>
            <button
              type="button"
              onClick={onOpenAlerts}
              className="text-xs font-semibold text-[#0F3D36] hover:underline"
            >
              Ver todas ({smartAlerts.length})
            </button>
          </div>

          {priorityAlerts.length === 0 ? (
            <div className="p-5 rounded-[14px] bg-[#EEF4E3]/60 border border-[#C5D9A3] text-center space-y-1">
              <CheckCircle2 className="w-7 h-7 text-[#2F5D3A] mx-auto" />
              <p className="text-xs font-bold text-[#173B33]">Jornada despejada en el predio</p>
              <p className="text-[11px] text-[#6B7A74]">
                No hay retiros críticos, secados vencidos ni rotaciones atrasadas hoy.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {priorityAlerts.map(alert => (
                <div
                  key={alert.id}
                  className={`p-3 rounded-[12px] border flex items-center justify-between gap-3 ${
                    alert.severity === 'critical'
                      ? 'bg-[#FBE4DF]/70 border-[#F2C0B6] text-[#9B3321]'
                      : alert.severity === 'warning'
                      ? 'bg-[#FDF3DC] border-[#F0D79E] text-[#7D5708]'
                      : 'bg-[#FAF6EF] border-[#E8E0D0] text-[#173B33]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold">{alert.title}</span>
                      {alert.animalTag && (
                        <span className="px-1.5 py-0.5 rounded bg-[#FFFDF9] border border-[#E8E0D0] text-[10px] font-mono font-bold text-[#173B33]">
                          {alert.animalTag}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] opacity-90 truncate sm:whitespace-normal">{alert.subtitle}</p>
                  </div>
                  {alert.targetTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab(alert.targetTab as AppTab)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] bg-[#FFFDF9] border border-[#E8E0D0] text-[#173B33] text-[11px] font-bold shrink-0"
                    >
                      <span>Ir</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[20px] p-5 space-y-3">
          <h3 className="font-display text-base font-bold text-[#173B33]">
            Accesos operativos de campo
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => onNavigateTab('reproduction')}
              className="p-3 rounded-[12px] bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] flex items-center justify-between"
            >
              <span className="font-semibold text-[#173B33] flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-[#0F3D36]" />
                Reproducción e inseminación
              </span>
              <span className="text-[11px] font-bold text-[#2F5D3A] tabular-nums">
                {metrics.openPregnancies} reg.
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('health')}
              className="p-3 rounded-[12px] bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] flex items-center justify-between"
            >
              <span className="font-semibold text-[#173B33] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#C8602F]" />
                Sanidad, mastitis y retiros
              </span>
              <span className="text-[11px] font-bold text-[#9B3321] tabular-nums">
                {metrics.activeWithdrawals} retiros
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenBulk}
              className="p-3 rounded-[12px] bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] flex items-center justify-between"
            >
              <span className="font-semibold text-[#173B33] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#0F3D36]" />
                Vacunación, pesaje y traslado por lote
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#6B7A74]" />
            </button>

            <button
              type="button"
              onClick={onOpenBackup}
              className="p-3 rounded-[12px] bg-[#FAF6EF] hover:bg-[#F1EADB] border border-[#E8E0D0] flex items-center justify-between"
            >
              <span className="font-semibold text-[#173B33] flex items-center gap-2">
                <Database className="w-4 h-4 text-[#2F5D3A]" />
                Respaldos locales y automáticos
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#6B7A74]" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
