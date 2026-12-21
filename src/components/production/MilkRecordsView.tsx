import React, { useState, useMemo, useEffect } from 'react';
import {
  Milk,
  Plus,
  FileSpreadsheet,
  FileText,
  AlertCircle,
  Loader2,
  Droplets,
  UserCheck,
  Trash2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  HERD_TANK_ANIMAL_ID,
  isBulkTankMilking,
  type MilkingRecord,
  type MilkingRecordScope,
  type MilkDiscardReason,
} from '../../types/production';
import type { Animal, Farm } from '../../types/animal';
import { db } from '../../db';
import { saveEntityWithOutbox, softDeleteEntityWithOutbox } from '../../db/mutations';
import { generateId } from '../../utils/id';
import { formatSaveError } from '../../utils/saveError';
import { readLastPref, saveLastPref } from '../../utils/formPrefs';
import { computeDailyHerdMilkTotals } from '../../services/productionAnalytics';
import { useOptionalAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

interface MilkRecordsViewProps {
  milkings: MilkingRecord[];
  animals: Animal[];
  currentFarmId: string;
  farms?: Farm[];
  onRefresh: () => void;
}

type MilkFilterMode = 'all' | 'herd_tank' | 'individual';

export const MilkRecordsView: React.FC<MilkRecordsViewProps> = ({
  milkings,
  animals,
  currentFarmId,
  farms = [],
  onRefresh,
}) => {
  const authState = useOptionalAuth();
  const { showToast } = useToast();
  const [showAddModal, setShowAddModal] = useState(false);
  const [filterMode, setFilterMode] = useState<MilkFilterMode>('all');
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [voidingId, setVoidingId] = useState<string | null>(null);

  const milkableAnimals = useMemo(
    () => animals.filter(a => a.purpose === 'milk' || a.gender === 'female'),
    [animals]
  );

  const defaultFarmId = useMemo(() => {
    if (currentFarmId && currentFarmId !== 'all') return currentFarmId;
    return farms[0]?.id || animals[0]?.farmId || 'farm-1';
  }, [currentFarmId, farms, animals]);

  // Modal state — defaults to `herd_tank` (daily bulk tank weighing)
  const [recordScope, setRecordScope] = useState<MilkingRecordScope>('herd_tank');
  const [modalFarmId, setModalFarmId] = useState<string>(defaultFarmId);
  const [selectedAnimalId, setSelectedAnimalId] = useState<string>(milkableAnimals[0]?.id || '');
  const [milkedCowsCount, setMilkedCowsCount] = useState<string>('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [shift, setShift] = useState<'AM' | 'NOON' | 'PM'>('AM');
  const [liters, setLiters] = useState<string>('');
  const [discardedLiters, setDiscardedLiters] = useState<string>('0');
  const [discardReason, setDiscardReason] = useState<MilkDiscardReason>('retiro_medicamento');
  const [fat, setFat] = useState<string>('');
  const [protein, setProtein] = useState<string>('');
  const [somaticCells, setSomaticCells] = useState<string>('');
  const [sampleOrigin, setSampleOrigin] = useState<'animal' | 'tanque'>('tanque');
  const [calfLiters, setCalfLiters] = useState<string>('');
  const [milkerName, setMilkerName] = useState<string>(
    () => authState?.user?.fullName || readLastPref('milker_name')
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Keep selectedAnimalId and modalFarmId synced when farm/animals load asynchronously
  useEffect(() => {
    if (!selectedAnimalId || !milkableAnimals.some(a => a.id === selectedAnimalId)) {
      setSelectedAnimalId(milkableAnimals[0]?.id || '');
    }
  }, [milkableAnimals, selectedAnimalId]);

  useEffect(() => {
    setModalFarmId(defaultFarmId);
  }, [defaultFarmId]);

  const animalMap = useMemo(() => new Map(animals.map(a => [a.id, a])), [animals]);

  const switchRecordScope = (next: MilkingRecordScope) => {
    setRecordScope(next);
    setSampleOrigin(next === 'herd_tank' ? 'tanque' : 'animal');
    setFormError(null);
  };

  const openAddModal = () => {
    setFormError(null);
    setModalFarmId(defaultFarmId);
    setDate(new Date().toISOString().split('T')[0]);
    if (!milkerName) {
      setMilkerName(authState?.user?.fullName || readLastPref('milker_name'));
    }
    setMilkedCowsCount(prev =>
      prev !== '' ? prev : milkableAnimals.length > 0 ? String(milkableAnimals.length) : ''
    );
    setShowAddModal(true);
  };

  const handleVoidRecord = async (record: MilkingRecord) => {
    setVoidingId(record.id);
    try {
      await softDeleteEntityWithOutbox(db.milkingRecords, 'milking', record);
      setConfirmVoidId(null);
      showToast('Registro de ordeño anulado.');
      onRefresh();
    } catch (err) {
      showToast(formatSaveError(err, 'No se pudo anular el registro de ordeño.'), 'error');
    } finally {
      setVoidingId(null);
    }
  };

  const filteredMilkings = useMemo(() => {
    if (filterMode === 'herd_tank') return milkings.filter(isBulkTankMilking);
    if (filterMode === 'individual') return milkings.filter(m => !isBulkTankMilking(m));
    return milkings;
  }, [milkings, filterMode]);

  const tankCount = useMemo(() => milkings.filter(isBulkTankMilking).length, [milkings]);
  const individualCount = useMemo(() => milkings.length - tankCount, [milkings.length, tankCount]);

  // Aggregate milk by date for charts (anti-double-counting when filterMode === 'all')
  const {
    chartData,
    sortedMilkings,
    totalLiters,
    discardedTotal,
    marketableTotal,
    avgPerDayOrShift,
  } = useMemo(() => {
    let sumLiters = 0;
    let sumDiscarded = 0;
    let data: Array<{ fecha: string; litros: number }> = [];

    if (filterMode === 'all') {
      const dailyTotals = computeDailyHerdMilkTotals(milkings);
      for (const day of dailyTotals) {
        sumLiters += day.totalLiters;
        sumDiscarded += day.discardedLiters;
      }
      data = dailyTotals
        .slice(-14)
        .map(d => ({ fecha: d.date.slice(5), litros: Number(d.totalLiters.toFixed(1)) }));
    } else {
      const dateMap = new Map<string, number>();
      for (const m of filteredMilkings) {
        const disc = Math.max(0, Math.min(m.liters, m.discardedLiters || 0));
        dateMap.set(m.date, (dateMap.get(m.date) || 0) + m.liters);
        sumLiters += m.liters;
        sumDiscarded += disc;
      }
      data = Array.from(dateMap.entries())
        .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
        .slice(-14)
        .map(([d, l]) => ({ fecha: d.slice(5), litros: Number(l.toFixed(1)) }));
    }

    const sorted = [...filteredMilkings].sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return a.shift === 'PM' && b.shift === 'AM' ? -1 : a.shift === 'AM' && b.shift === 'PM' ? 1 : 0;
    });

    const avg =
      filterMode === 'all'
        ? data.length > 0
          ? (sumLiters / Math.max(1, computeDailyHerdMilkTotals(milkings).length)).toFixed(1)
          : '0'
        : filteredMilkings.length > 0
        ? (sumLiters / filteredMilkings.length).toFixed(1)
        : '0';

    return {
      chartData: data,
      sortedMilkings: sorted,
      totalLiters: sumLiters,
      discardedTotal: sumDiscarded,
      marketableTotal: Math.max(0, sumLiters - sumDiscarded),
      avgPerDayOrShift: avg,
    };
  }, [milkings, filteredMilkings, filterMode]);

  const liveAvgPerCow = useMemo(() => {
    const l = Number(liters);
    const c = Number(milkedCowsCount);
    if (recordScope === 'herd_tank' && Number.isFinite(l) && l > 0 && Number.isFinite(c) && c > 0) {
      return (l / c).toFixed(1);
    }
    return null;
  }, [liters, milkedCowsCount, recordScope]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedLiters = Number(liters);
    if (!Number.isFinite(parsedLiters) || parsedLiters <= 0) {
      setFormError('Ingresa un valor de litros totales mayor a 0.');
      return;
    }

    if (recordScope === 'individual' && !selectedAnimalId) {
      setFormError(
        'Selecciona una vaca para el control individual, o cambia el interruptor a "Tanque general".'
      );
      return;
    }

    const selectedAnimal = recordScope === 'individual' ? animalMap.get(selectedAnimalId) : undefined;
    const resolvedFarmId = selectedAnimal?.farmId || modalFarmId || defaultFarmId;
    if (!resolvedFarmId) {
      setFormError('No se pudo determinar la finca activa. Selecciona una hacienda e intenta de nuevo.');
      return;
    }

    const parsedDiscarded = Math.max(0, Math.min(parsedLiters, Number(discardedLiters) || 0));
    const parsedCowsCount =
      recordScope === 'herd_tank' && milkedCowsCount.trim() !== ''
        ? Math.max(1, Math.round(Number(milkedCowsCount)))
        : undefined;

    const newMilking: MilkingRecord = {
      id: generateId('milk'),
      farmId: resolvedFarmId,
      animalId: recordScope === 'herd_tank' ? HERD_TANK_ANIMAL_ID : selectedAnimalId,
      recordScope,
      milkedCowsCount:
        parsedCowsCount && Number.isFinite(parsedCowsCount) ? parsedCowsCount : undefined,
      date,
      shift,
      liters: parsedLiters,
      discardedLiters: parsedDiscarded > 0 ? parsedDiscarded : undefined,
      discardReason: parsedDiscarded > 0 ? discardReason : undefined,
      fatPercentage: fat !== '' && Number.isFinite(Number(fat)) ? Number(fat) : undefined,
      proteinPercentage: protein !== '' && Number.isFinite(Number(protein)) ? Number(protein) : undefined,
      somaticCellCount:
        somaticCells !== '' && Number.isFinite(Number(somaticCells)) ? Number(somaticCells) : undefined,
      sampleOrigin: recordScope === 'herd_tank' ? 'tanque' : sampleOrigin,
      calfConsumptionLiters:
        calfLiters !== '' && Number.isFinite(Number(calfLiters)) ? Number(calfLiters) : undefined,
      milkerName: milkerName.trim() || undefined,
      createdAt: Date.now(),
    };

    setIsSaving(true);
    try {
      await saveEntityWithOutbox(db.milkingRecords, 'milking', 'create', newMilking);
      if (milkerName.trim()) {
        saveLastPref('milker_name', milkerName.trim());
      }
      setLiters('');
      setDiscardedLiters('0');
      setCalfLiters('');
      setFat('');
      setProtein('');
      setSomaticCells('');
      setFormError(null);
      setShowAddModal(false);
      showToast(
        recordScope === 'herd_tank'
          ? `Ordeño guardado: ${parsedLiters} L (Tanque general).`
          : `Ordeño guardado: ${parsedLiters} L.`
      );
      onRefresh();
    } catch (err) {
      console.error('[MILKING SAVE ERROR]', err);
      setFormError(
        formatSaveError(
          err,
          'No se pudo guardar el registro de ordeño. Verifica tu espacio local e intenta nuevamente.'
        )
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[30px] font-bold text-[#173B33] tracking-tight leading-tight">
            Producción de leche
          </h1>
          <p className="text-[13px] sm:text-sm text-[#6B7A74] mt-1 font-medium">
            {totalLiters.toFixed(0)} L totales · {marketableTotal.toFixed(0)} L comercializables ·{' '}
            {discardedTotal.toFixed(1)} L descartados (retiro/calostro)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={async () => {
              const { ExcelService } = await import('../../services/excelService');
              await ExcelService.exportMilkRecordsToExcel(filteredMilkings, animalMap);
            }}
            className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-semibold rounded-[12px] bg-[#FFFDF9] hover:bg-[#FAF6EF] border border-[#E8E0D0] text-[#173B33]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#2F5D3A]" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              const { exportTableToPdf } = await import('../../services/reportExportService');
              exportTableToPdf({
                title: 'Producción y Calidad de Leche',
                farmName: 'Registro de Ordeño',
                kpis: [
                  { label: 'Total ordeñado', value: `${totalLiters.toFixed(1)} L` },
                  { label: 'Comercializable', value: `${marketableTotal.toFixed(1)} L` },
                  { label: 'Descartada', value: `${discardedTotal.toFixed(1)} L` },
                ],
                columns: ['Fecha', 'Turno', 'Tipo / Chapeta', 'Litros', 'Descartada (L)', 'Grasa %', 'Prot %', 'RCS'],
                rows: filteredMilkings.map(m => {
                  const isTank = isBulkTankMilking(m);
                  const a = isTank ? undefined : animalMap.get(m.animalId);
                  return [
                    m.date,
                    m.shift,
                    isTank
                      ? m.milkedCowsCount
                        ? `Tanque general (${m.milkedCowsCount} vacas)`
                        : 'Tanque general'
                      : a?.earTagCode || m.animalId,
                    m.liters,
                    m.discardedLiters || 0,
                    m.fatPercentage ?? '—',
                    m.proteinPercentage ?? '—',
                    m.somaticCellCount ?? '—',
                  ];
                }),
              });
            }}
            className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-semibold rounded-[12px] bg-[#FFFDF9] hover:bg-[#FAF6EF] border border-[#E8E0D0] text-[#173B33]"
          >
            <FileText className="w-3.5 h-3.5 text-[#C8602F]" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center justify-center h-10 px-4 text-[13px] font-semibold rounded-[12px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] transition-colors shadow-2xs"
          >
            <Plus className="w-4 h-4 mr-1.5" strokeWidth={2} />
            Registrar ordeño
          </button>
        </div>
      </div>

      {/* Filter pills */}
      <div className="inline-flex items-center p-1 rounded-[12px] bg-[#F1EADB] border border-[#E8E0D0] gap-1">
        {(
          [
            { id: 'all', label: `Todos (${milkings.length})` },
            { id: 'herd_tank', label: `Tanque general (${tankCount})` },
            { id: 'individual', label: `Por vaca (${individualCount})` },
          ] as Array<{ id: MilkFilterMode; label: string }>
        ).map(opt => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setFilterMode(opt.id)}
            className={`px-3 py-1.5 rounded-[9px] text-xs font-semibold transition-colors ${
              filterMode === opt.id
                ? 'bg-[#173B33] text-[#FFFDF9] shadow-2xs'
                : 'text-[#173B33]/75 hover:text-[#173B33] hover:bg-[#FFFDF9]/60'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Chart */}
      <div className="bg-[#FFFDF9] p-5 rounded-[18px] border border-[#E8E0D0] shadow-[0_2px_8px_rgba(0,0,0,0.05)]">
        <h2 className="text-sm font-bold text-[#173B33] mb-4 flex flex-wrap items-center justify-between gap-2">
          <span>
            Curva de producción diaria (últimas 2 semanas)
            {filterMode === 'all' && tankCount > 0 && individualCount > 0 && (
              <span className="ml-2 text-[11px] font-normal text-[#6B7A74]">
                Sin doble conteo (prioriza tanque diario)
              </span>
            )}
          </span>
          <span className="text-xs text-[#2F5D3A] font-semibold bg-[#DDEBC8] px-2.5 py-1 rounded-[10px]">
            Promedio: {avgPerDayOrShift} L/{filterMode === 'all' ? 'día' : 'ordeño'}
          </span>
        </h2>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="milkColor" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0F3D36" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="fecha" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#ffffff',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                }}
                formatter={(val: any) => [`${val} Litros`, 'Producción']}
              />
              <Area
                type="monotone"
                dataKey="litros"
                stroke="#2563eb"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#milkColor)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#FFFDF9] rounded-[18px] border border-[#E8E0D0] shadow-[0_2px_8px_rgba(0,0,0,0.05)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E8E0D0] flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#173B33]">Historial reciente de ordeños</h2>
          <span className="text-xs text-[#6B7A74] font-medium">
            {filteredMilkings.length} registros de leche
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#F1EADB] border-b border-[#E8E0D0] text-[11px] font-semibold text-[#6B7A74] uppercase tracking-[0.07em]">
              <tr>
                <th className="py-3 px-5">Fecha</th>
                <th className="py-3 px-4">Animal / Origen</th>
                <th className="py-3 px-4">Turno</th>
                <th className="py-3 px-4 text-right">Total (L)</th>
                <th className="py-3 px-4 text-right">Descartada</th>
                <th className="py-3 px-4 text-right">Grasa / Prot / RCS</th>
                <th className="py-3 px-4 text-right">Ternero</th>
                <th className="py-3 px-4">Operador</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D0]/70">
              {sortedMilkings.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 px-5 text-center text-xs text-[#6B7A74]">
                    Aún no hay registros de ordeño en esta vista. Pulsa{' '}
                    <strong>Registrar ordeño</strong> para empezar.
                  </td>
                </tr>
              ) : (
                sortedMilkings.slice(0, 20).map(m => {
                  const isTank = isBulkTankMilking(m);
                  const a = isTank ? undefined : animalMap.get(m.animalId);
                  return (
                    <tr key={m.id} className="hover:bg-[#F7F2E7] transition-colors">
                      <td className="py-2.5 px-4 font-medium text-gray-700 whitespace-nowrap tabular-nums">
                        {m.date}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {isTank ? (
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#E6F1EC] text-[#173B33] border border-[#C3DDD0]">
                              <Droplets className="w-3 h-3" />
                              Tanque general
                            </span>
                            {m.milkedCowsCount ? (
                              <span className="text-[11px] text-[#6B7A74] font-medium tabular-nums">
                                · {m.milkedCowsCount} vacas (
                                {(m.liters / m.milkedCowsCount).toFixed(1)} L/v)
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="font-bold text-gray-900">
                            <span className="font-mono">{a?.earTagCode || m.animalId}</span>{' '}
                            <span className="font-normal text-gray-500 text-[11px]">
                              ({a?.name || 'Vaca'})
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            m.shift === 'AM'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : m.shift === 'NOON'
                              ? 'bg-sky-50 text-sky-800 border border-sky-200'
                              : 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                          }`}
                        >
                          {m.shift}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-extrabold text-blue-600 tabular-nums whitespace-nowrap">
                        {m.liters.toFixed(1)} L
                      </td>
                      <td className="py-2.5 px-4 text-right text-rose-700 font-semibold tabular-nums whitespace-nowrap">
                        {m.discardedLiters ? `${m.discardedLiters.toFixed(1)} L` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-gray-600 tabular-nums whitespace-nowrap">
                        {m.fatPercentage ? `${m.fatPercentage}%` : '—'} /{' '}
                        {m.proteinPercentage ? `${m.proteinPercentage}%` : '—'}
                        {m.somaticCellCount ? ` · ${m.somaticCellCount}k` : ''}
                      </td>
                      <td className="py-2.5 px-4 text-right text-gray-500 tabular-nums whitespace-nowrap">
                        {m.calfConsumptionLiters ? `${m.calfConsumptionLiters} L` : '0 L'}
                      </td>
                      <td className="py-2.5 px-4 text-gray-500">{m.milkerName || '—'}</td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {confirmVoidId === m.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={voidingId === m.id}
                              onClick={() => void handleVoidRecord(m)}
                              className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold hover:bg-rose-700 disabled:opacity-50"
                            >
                              Sí
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmVoidId(null)}
                              className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 text-[10px] font-semibold hover:bg-gray-200"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmVoidId(m.id)}
                            aria-label="Anular registro de ordeño"
                            title="Anular registro"
                            className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal New Milking */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl border border-gray-100 p-6 space-y-4">
            <h2 className="text-base font-bold text-gray-900 flex items-center space-x-2">
              <Milk className="w-5 h-5 text-blue-600" />
              <span>Registrar Ordeño</span>
            </h2>

            <form onSubmit={handleSave} className="space-y-3 text-xs">
              {/* Segmented Switch: Tanque general (diario) vs Por vaca (control lechero) */}
              <div>
                <div
                  role="tablist"
                  aria-label="Modo de registro de ordeño"
                  className="grid grid-cols-2 p-1 bg-gray-100 rounded-xl gap-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={recordScope === 'herd_tank'}
                    onClick={() => switchRecordScope('herd_tank')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold transition-all ${
                      recordScope === 'herd_tank'
                        ? 'bg-[#173B33] text-white shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <Droplets className="w-3.5 h-3.5" />
                    <span>Tanque general</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={recordScope === 'individual'}
                    onClick={() => switchRecordScope('individual')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold transition-all ${
                      recordScope === 'individual'
                        ? 'bg-[#173B33] text-white shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Por vaca</span>
                  </button>
                </div>
                <p className="text-[11px] text-gray-500 mt-1.5">
                  {recordScope === 'herd_tank'
                    ? 'Pesaje diario del tanque completo (no duplica el control individual del mismo día).'
                    : 'Control lechero individual (cada 15 días o mensual) vinculado a la ficha de la vaca.'}
                </p>
              </div>

              {currentFarmId === 'all' && farms.length > 1 && (
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Finca</label>
                  <select
                    value={modalFarmId}
                    onChange={e => setModalFarmId(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-2 focus:ring-ranch-500"
                  >
                    {farms.map(f => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {recordScope === 'herd_tank' ? (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-gray-700">
                      Vacas ordeñadas <span className="font-normal text-gray-400">(opcional)</span>
                    </label>
                    {liveAvgPerCow && (
                      <span className="text-[11px] font-bold text-[#2F5D3A] bg-[#DDEBC8] px-2 py-0.5 rounded-md tabular-nums">
                        {liveAvgPerCow} L / vaca
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={milkedCowsCount}
                    onChange={e => setMilkedCowsCount(e.target.value)}
                    placeholder="ej. 35"
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-2 focus:ring-ranch-500"
                  />
                </div>
              ) : milkableAnimals.length === 0 ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Aún no tienes vacas registradas en esta finca. Cambia a{' '}
                    <button
                      type="button"
                      onClick={() => switchRecordScope('herd_tank')}
                      className="font-bold underline"
                    >
                      Tanque general
                    </button>{' '}
                    para guardar la producción diaria del tanque.
                  </span>
                </div>
              ) : (
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Vaca en Ordeño</label>
                  <select
                    value={selectedAnimalId}
                    onChange={e => setSelectedAnimalId(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-2 focus:ring-ranch-500"
                  >
                    {milkableAnimals.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.earTagCode} - {a.name || 'Sin nombre'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Fecha</label>
                  <input
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-2 focus:ring-ranch-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Turno</label>
                  <select
                    value={shift}
                    onChange={e => setShift(e.target.value as 'AM' | 'NOON' | 'PM')}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-2 focus:ring-ranch-500"
                  >
                    <option value="AM">Mañana (AM)</option>
                    <option value="NOON">Mediodía</option>
                    <option value="PM">Tarde (PM)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Litros totales</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={liters}
                    onChange={e => setLiters(e.target.value)}
                    placeholder={recordScope === 'herd_tank' ? 'ej. 500' : 'ej. 14.5'}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-bold text-sm focus:ring-2 focus:ring-ranch-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Descartada (L)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={discardedLiters}
                    onChange={e => setDiscardedLiters(e.target.value)}
                    className="w-full px-3 py-2 bg-rose-50/70 border border-rose-200 rounded-xl font-semibold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Ternero (L)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={calfLiters}
                    onChange={e => setCalfLiters(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium"
                  />
                </div>
              </div>

              {Number(discardedLiters) > 0 && (
                <div>
                  <label className="block font-bold text-rose-800 mb-1">Motivo de descarte</label>
                  <select
                    value={discardReason}
                    onChange={e => setDiscardReason(e.target.value as MilkDiscardReason)}
                    className="w-full px-3 py-2 bg-rose-50 border border-rose-200 rounded-xl font-medium"
                  >
                    <option value="retiro_medicamento">Retiro farmacológico / antibiótico</option>
                    <option value="mastitis">Mastitis activa</option>
                    <option value="calostro">Calostro (cría)</option>
                    <option value="otro">Otro motivo</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Grasa %</label>
                  <input
                    type="number"
                    step="0.1"
                    value={fat}
                    onChange={e => setFat(e.target.value)}
                    placeholder="opc."
                    className="w-full px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Proteína %</label>
                  <input
                    type="number"
                    step="0.1"
                    value={protein}
                    onChange={e => setProtein(e.target.value)}
                    placeholder="opc."
                    className="w-full px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">RCS (x1000)</label>
                  <input
                    type="number"
                    value={somaticCells}
                    onChange={e => setSomaticCells(e.target.value)}
                    placeholder="ej. 180"
                    className="w-full px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Muestra</label>
                  <select
                    value={recordScope === 'herd_tank' ? 'tanque' : sampleOrigin}
                    disabled={recordScope === 'herd_tank'}
                    onChange={e => setSampleOrigin(e.target.value as 'animal' | 'tanque')}
                    className="w-full px-2 py-1.5 bg-gray-50 border border-gray-200 rounded-xl disabled:opacity-70"
                  >
                    <option value="animal">Individual</option>
                    <option value="tanque">Tanque</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Operador / Ordeñador <span className="font-normal text-gray-400">(opcional)</span>
                </label>
                <input
                  type="text"
                  value={milkerName}
                  onChange={e => setMilkerName(e.target.value)}
                  placeholder="ej. Nombre del ordeñador"
                  className="w-full px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-xl"
                />
              </div>

              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-[11px] text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="pt-3 border-t border-gray-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 font-semibold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving || (recordScope === 'individual' && milkableAnimals.length === 0)}
                  className="px-5 py-2 font-bold bg-ranch-600 hover:bg-ranch-700 text-white rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Guardar Ordeño</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
