import React, { useState, useMemo, useEffect } from 'react';
import { Scale, Plus, Bluetooth, TrendingUp, Target, FileSpreadsheet, FileText, Usb, AlertCircle, Loader2, Trash2 } from 'lucide-react';
import type { WeightMilestone, WeightRecord } from '../../types/production';
import type { Animal } from '../../types/animal';
import { db } from '../../db';
import { saveEntityWithOutbox, softDeleteEntityWithOutbox } from '../../db/mutations';
import { computeWeightMetrics } from '../../services/productionAnalytics';
import { readWeightFromHardwareScale } from '../../services/hardwareAdapterService';
import { generateId } from '../../utils/id';
import { formatSaveError } from '../../utils/saveError';
import { readLastPref, saveLastPref } from '../../utils/formPrefs';
import { useToast } from '../../context/ToastContext';

interface WeightRecordsViewProps {
  weights: WeightRecord[];
  animals: Animal[];
  currentFarmId?: string;
  onRefresh: () => void;
}

const MILESTONE_LABELS: Record<WeightMilestone, string> = {
  periodico: 'Periódico',
  inicial: 'Peso inicial (ingreso)',
  nacimiento: 'Nacimiento',
  destete: 'Destete',
  ano: 'Año (12m)',
  venta: 'Salida / Venta',
};

export const WeightRecordsView: React.FC<WeightRecordsViewProps> = ({
  weights,
  animals,
  currentFarmId,
  onRefresh
}) => {
  const { showToast } = useToast();
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedAnimalId, setSelectedAnimalId] = useState<string>(animals[0]?.id || '');
  const [weightKg, setWeightKg] = useState<string>('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [milestone, setMilestone] = useState<WeightMilestone>('periodico');
  const [bcsScore, setBcsScore] = useState<string>('');
  const [bcsScale, setBcsScale] = useState<'1-5' | '1-9'>('1-5');
  const [evaluatorName, setEvaluatorName] = useState(() => readLastPref('evaluator_name'));
  const [targetSaleWeightKg, setTargetSaleWeightKg] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [scaleStatusMsg, setScaleStatusMsg] = useState<string | null>(null);
  const [weightSource, setWeightSource] = useState<'manual' | 'bluetooth_scale'>('manual');
  const [isBluetoothReading, setIsBluetoothReading] = useState(false);

  useEffect(() => {
    if (!selectedAnimalId || !animals.some(a => a.id === selectedAnimalId)) {
      setSelectedAnimalId(animals[0]?.id || '');
    }
  }, [animals, selectedAnimalId]);

  const animalMap = useMemo(() => new Map(animals.map(a => [a.id, a])), [animals]);

  const saleProjections = useMemo(() => {
    return animals
      .filter((a) => a.status === 'active' && a.targetSaleWeightKg && a.targetSaleWeightKg > 0)
      .map((a) => {
        const wList = weights.filter((w) => w.animalId === a.id);
        const metrics = computeWeightMetrics(wList, a.targetSaleWeightKg);
        return { animal: a, metrics };
      });
  }, [animals, weights]);

  const handleReadHardwareScale = async (mode: 'bluetooth' | 'serial') => {
    setIsBluetoothReading(true);
    setScaleStatusMsg(null);
    setFormError(null);
    try {
      const res = await readWeightFromHardwareScale(mode);
      if (res.ok && res.weightKg) {
        setWeightKg(String(res.weightKg));
        setWeightSource('bluetooth_scale');
        setScaleStatusMsg(`Peso leído desde báscula (${res.rawFrame || mode}): ${res.weightKg} kg`);
      } else {
        setScaleStatusMsg(res.error || 'No se recibió lectura de la báscula.');
      }
    } finally {
      setIsBluetoothReading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const selectedAnimal = animalMap.get(selectedAnimalId);
    if (!selectedAnimalId || !selectedAnimal) {
      setFormError('Selecciona un animal válido antes de guardar el pesaje.');
      return;
    }

    const parsedWeight = Number(weightKg);
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0) {
      setFormError('El peso debe ser un número positivo mayor a 0 kg.');
      return;
    }

    let parsedBcs: number | undefined;
    if (bcsScore.trim()) {
      parsedBcs = Number(bcsScore);
      const maxScale = bcsScale === '1-5' ? 5 : 9;
      if (!Number.isFinite(parsedBcs) || parsedBcs < 1 || parsedBcs > maxScale) {
        setFormError(`La condición corporal debe estar entre 1 y ${maxScale} (escala ${bcsScale}).`);
        return;
      }
    }

    const resolvedFarmId =
      selectedAnimal.farmId || (currentFarmId && currentFarmId !== 'all' ? currentFarmId : 'farm-1');

    setIsSaving(true);
    try {
      // Calculate ADG compared strictly to earlier dates (reject zero-day interval!)
      const previousWeights = (
        await db.weightRecords.where('animalId').equals(selectedAnimalId).toArray()
      )
        .filter((w) => w.date < date && w.weightKg > 0)
        .sort((a, b) => b.date.localeCompare(a.date));

      let averageDailyGainKg: number | undefined;
      if (previousWeights.length > 0) {
        const prev = previousWeights[0];
        const days = Math.round(
          (new Date(`${date}T00:00:00Z`).getTime() - new Date(`${prev.date}T00:00:00Z`).getTime()) /
            86_400_000
        );
        if (days > 0) {
          const gain = parsedWeight - prev.weightKg;
          averageDailyGainKg = Number((gain / days).toFixed(2));
        }
      }

      const newWeight: WeightRecord = {
        id: generateId('wt'),
        farmId: resolvedFarmId,
        animalId: selectedAnimalId,
        date,
        weightKg: parsedWeight,
        milestone,
        averageDailyGainKg,
        bodyConditionScore: parsedBcs,
        bodyConditionScale: parsedBcs !== undefined ? bcsScale : undefined,
        evaluatorName: evaluatorName.trim() || undefined,
        source: weightSource,
        createdAt: Date.now()
      };

      await saveEntityWithOutbox(db.weightRecords, 'weight', 'create', newWeight);

      const parsedTarget = Number(targetSaleWeightKg);
      await saveEntityWithOutbox(db.animals, 'animal', 'update', {
        ...selectedAnimal,
        currentWeightKg: parsedWeight,
        targetSaleWeightKg:
          Number.isFinite(parsedTarget) && parsedTarget > 0
            ? parsedTarget
            : selectedAnimal.targetSaleWeightKg,
        updatedAt: Date.now(),
        version: (selectedAnimal.version || 1) + 1,
      });

      if (evaluatorName.trim()) {
        saveLastPref('evaluator_name', evaluatorName.trim());
      }
      setWeightKg('');
      setWeightSource('manual');
      setBcsScore('');
      setTargetSaleWeightKg('');
      setShowAddModal(false);
      showToast(`Pesaje guardado: ${parsedWeight} kg (${selectedAnimal.earTagCode}).`);
      onRefresh();
    } catch (err) {
      console.error('[WEIGHT SAVE ERROR]', err);
      setFormError(formatSaveError(err, 'No se pudo guardar el pesaje. Intenta de nuevo.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[30px] font-bold text-[#173B33] tracking-tight leading-tight">
            Pesaje y ceba
          </h1>
          <p className="text-[13px] sm:text-sm text-[#6B7A74] mt-1 font-medium">
            {weights.length} pesajes registrados · Conexión con básculas y cálculo de ganancia diaria (GDP)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={async () => {
              const { ExcelService } = await import('../../services/excelService');
              await ExcelService.exportWeightRecordsToExcel(weights, animalMap);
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
                title: 'Pesajes y Ganancia Diaria (GDP)',
                farmName: 'Control de Báscula',
                columns: ['Fecha', 'Chapeta', 'Nombre', 'Peso (kg)', 'GDP (kg/día)', 'Hito', 'CC'],
                rows: weights.map(w => {
                  const a = animalMap.get(w.animalId);
                  return [
                    w.date,
                    a?.earTagCode || w.animalId,
                    a?.name || '—',
                    w.weightKg,
                    w.averageDailyGainKg ?? '—',
                    w.milestone || 'periodico',
                    w.bodyConditionScore ?? '—',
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
            onClick={() => {
              setFormError(null);
              setDate(new Date().toISOString().split('T')[0]);
              setShowAddModal(true);
            }}
            className="inline-flex items-center justify-center h-10 px-4 text-[13px] font-semibold rounded-[12px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] transition-colors shadow-2xs"
          >
            <Plus className="w-4 h-4 mr-1.5" strokeWidth={2} />
            Registrar pesaje
          </button>
        </div>
      </div>

      {/* Target Sale Weight Projections (TASK-049) */}
      {saleProjections.length > 0 && (
        <div className="bg-[#FFFDF9] rounded-[18px] border border-[#E8E0D0] p-4 space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#173B33] flex items-center gap-1.5">
            <Target className="w-4 h-4 text-[#C8602F]" />
            <span>Proyección de Venta por Peso Objetivo</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {saleProjections.map(({ animal, metrics }) => (
              <div key={animal.id} className="p-3 rounded-xl bg-[#FAF6EF] border border-[#E8E0D0]">
                <div className="flex items-center justify-between font-bold text-[#173B33]">
                  <span>{animal.earTagCode} · {animal.name || 'Animal'}</span>
                  <span className="text-[#C8602F]">Meta: {animal.targetSaleWeightKg} kg</span>
                </div>
                <p className="text-[11px] text-[#6B7A74] mt-1">
                  Actual: <strong>{metrics.latestWeightKg ?? animal.currentWeightKg ?? '—'} kg</strong>
                  {metrics.projectedSaleDate && ` · Est. salida: ${metrics.projectedSaleDate}`}
                </p>
                <p className="text-[10px] text-[#6B7A74] mt-0.5">{metrics.projectionNote}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-[#FFFDF9] rounded-[18px] border border-[#E8E0D0] shadow-[0_2px_8px_rgba(0,0,0,0.05)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E8E0D0] flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#173B33]">Historial de pesajes y ganancia diaria (GDP)</h2>
          <span className="text-xs text-[#6B7A74] font-medium">{weights.length} registros</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#F1EADB] border-b border-[#E8E0D0] text-[11px] font-semibold text-[#6B7A74] uppercase tracking-[0.07em]">
              <tr>
                <th className="py-3 px-5">Fecha / Hito</th>
                <th className="py-3 px-4">Animal / Chapeta</th>
                <th className="py-3 px-4 text-right">Peso</th>
                <th className="py-3 px-4 text-right">Ganancia diaria (GDP)</th>
                <th className="py-3 px-4 text-right">Cond. Corporal</th>
                <th className="py-3 px-4">Fuente</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D0]/70">
              {[...weights]
                .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0))
                .map(w => {
                const a = animalMap.get(w.animalId);
                const isBluetooth = w.source === 'bluetooth_scale';
                return (
                  <tr key={w.id} className="hover:bg-[#F7F2E7] transition-colors">
                    <td className="py-3 px-5 font-medium text-[#173B33] tabular-nums">
                      <div>{w.date}</div>
                      {w.milestone && (
                        <span className="text-[10px] text-[#6B7A74]">
                          {MILESTONE_LABELS[w.milestone] || w.milestone}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-bold text-[#173B33]">
                      {a?.earTagCode} <span className="font-normal text-[#6B7A74] text-xs">({a?.name || 'Animal'})</span>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-[#173B33] text-sm tabular-nums">
                      {w.weightKg} kg
                    </td>
                    <td className="py-3 px-4 text-right">
                      {w.averageDailyGainKg !== undefined ? (
                        <span className={`inline-flex items-center font-semibold px-2.5 py-0.5 rounded-[8px] text-xs tabular-nums ${
                          w.averageDailyGainKg >= 0.8 ? 'bg-[#DDEBC8] text-[#2F5D3A]' : w.averageDailyGainKg >= 0 ? 'bg-[#FDF1D6] text-[#7A5210]' : 'bg-[#FBE4DF] text-[#9B3321]'
                        }`}>
                          <TrendingUp className="w-3 h-3 mr-1" />
                          {w.averageDailyGainKg >= 0 ? `+${w.averageDailyGainKg}` : w.averageDailyGainKg} kg/día
                        </span>
                      ) : (
                        <span className="text-[#6B7A74] text-xs">Base / Mismo día</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-semibold text-[#173B33] tabular-nums">
                      {w.bodyConditionScore !== undefined
                        ? `${w.bodyConditionScore} (${w.bodyConditionScale || '1-5'})`
                        : '—'}
                    </td>
                    <td className="py-3 px-4">
                      {isBluetooth ? (
                        <span className="inline-flex items-center text-xs font-medium text-[#173B33] bg-[#FAF6EF] border border-[#E8E0D0] px-2.5 py-1 rounded-[8px]">
                          <Bluetooth className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
                          Báscula Bluetooth
                        </span>
                      ) : (
                        <span className="inline-flex items-center text-xs font-medium text-[#2F5D3A] bg-[#EEF4E3] border border-[#C9DDA8] px-2.5 py-1 rounded-[8px]">
                          <Scale className="w-3.5 h-3.5 mr-1.5 text-[#2F5D3A]" />
                          Registro manual
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {confirmVoidId === w.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={voidingId === w.id}
                            onClick={async () => {
                              setVoidingId(w.id);
                              try {
                                await softDeleteEntityWithOutbox(db.weightRecords, 'weight', w);
                                setConfirmVoidId(null);
                                showToast('Pesaje anulado correctamente.');
                                onRefresh();
                              } catch (err) {
                                showToast(formatSaveError(err, 'No se pudo anular el pesaje.'), 'error');
                              } finally {
                                setVoidingId(null);
                              }
                            }}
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
                          onClick={() => setConfirmVoidId(w.id)}
                          aria-label="Anular pesaje"
                          title="Anular registro"
                          className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add Weight */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl border border-gray-100 p-6 space-y-4">
            <h2 className="text-base font-bold text-gray-900 flex items-center space-x-2">
              <Scale className="w-5 h-5 text-amber-600" />
              <span>Registrar Pesaje de Corral</span>
            </h2>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              {formError && (
                <div className="p-2.5 bg-[#FBE4DF] border border-[#F2C0B6] rounded-xl text-[#9B3321] font-semibold">
                  {formError}
                </div>
              )}
              {animals.length === 0 ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Aún no tienes animales registrados en esta finca. Registra primero un animal en el módulo de{' '}
                    <strong>Animales</strong> para guardar pesajes.
                  </span>
                </div>
              ) : (
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Seleccionar Animal</label>
                  <select
                    value={selectedAnimalId}
                    onChange={e => setSelectedAnimalId(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-2 focus:ring-ranch-500"
                  >
                    {animals.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.earTagCode} - {a.name || 'Sin nombre'} (Actual: {a.currentWeightKg || '—'} kg)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Mode Selector: Manual (default) vs Bluetooth */}
              <div className="flex items-center justify-between gap-2 p-2.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWeightSource('manual')}
                    className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] transition-colors ${
                      weightSource === 'manual'
                        ? 'bg-[#C5D9A3] text-[#173B33]'
                        : 'text-[#6B7A74] hover:text-[#173B33]'
                    }`}
                  >
                    Registro manual
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeightSource('bluetooth_scale')}
                    className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] inline-flex items-center gap-1 transition-colors ${
                      weightSource === 'bluetooth_scale'
                        ? 'bg-[#C5D9A3] text-[#173B33]'
                        : 'text-[#6B7A74] hover:text-[#173B33]'
                    }`}
                  >
                    <Bluetooth className="w-3 h-3" />
                    Báscula Bluetooth
                  </button>
                </div>

                {weightSource === 'bluetooth_scale' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleReadHardwareScale('bluetooth')}
                      disabled={isBluetoothReading}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold text-[11px] bg-[#0F3D36] hover:bg-[#164C43] text-[#FFFDF9]"
                    >
                      <Bluetooth className="w-3 h-3" />
                      <span>{isBluetoothReading ? 'Leyendo...' : 'Bluetooth (BLE)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReadHardwareScale('serial')}
                      disabled={isBluetoothReading}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold text-[11px] bg-[#FFFDF9] border border-[#E8E0D0] text-[#173B33] hover:bg-[#FAF6EF]"
                    >
                      <Usb className="w-3 h-3" />
                      <span>USB / Serial</span>
                    </button>
                  </div>
                )}
              </div>

              {scaleStatusMsg && (
                <div className="p-2.5 rounded-xl bg-[#EEF4E3] border border-[#C5D9A3] text-[11px] font-semibold text-[#173B33]">
                  {scaleStatusMsg}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#173B33] mb-1">Peso (Kg)</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={weightKg}
                    placeholder="ej. 420"
                    onChange={e => {
                      setWeightKg(e.target.value);
                      setWeightSource('manual');
                    }}
                    className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl font-bold text-lg text-[#173B33]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Fecha de Pesaje</label>
                  <input
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium focus:ring-2 focus:ring-ranch-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#173B33] mb-1">Hito del pesaje</label>
                  <select
                    value={milestone}
                    onChange={e => setMilestone(e.target.value as WeightMilestone)}
                    className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl"
                  >
                    <option value="periodico">Periódico</option>
                    <option value="inicial">Peso inicial / ingreso</option>
                    <option value="nacimiento">Nacimiento</option>
                    <option value="destete">Destete</option>
                    <option value="ano">Año (12 meses)</option>
                    <option value="venta">Salida / Venta</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#173B33] mb-1">Peso objetivo venta (kg)</label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    value={targetSaleWeightKg}
                    onChange={e => setTargetSaleWeightKg(e.target.value)}
                    placeholder="Opcional (ej. 480)"
                    className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 p-3 bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl">
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Cond. corporal</label>
                  <input
                    type="number"
                    step="0.25"
                    value={bcsScore}
                    onChange={e => setBcsScore(e.target.value)}
                    placeholder={bcsScale === '1-5' ? '1.0 - 5.0' : '1 - 9'}
                    className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Escala</label>
                  <select
                    value={bcsScale}
                    onChange={e => setBcsScale(e.target.value as '1-5' | '1-9')}
                    className="w-full px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-lg"
                  >
                    <option value="1-5">1 a 5 (Lechería)</option>
                    <option value="1-9">1 a 9 (Carne)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Evaluador</label>
                  <input
                    type="text"
                    value={evaluatorName}
                    onChange={e => setEvaluatorName(e.target.value)}
                    placeholder="Zootecnista..."
                    className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-lg"
                  />
                </div>
              </div>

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
                  disabled={isSaving || animals.length === 0}
                  className="px-5 py-2 font-bold bg-ranch-600 hover:bg-ranch-700 text-white rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Guardar Pesaje</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
