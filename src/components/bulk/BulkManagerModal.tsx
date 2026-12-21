import React, { useMemo, useState, useRef } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle,
  AlertCircle,
  Layers,
  Check,
  Syringe,
  ArrowRightLeft,
  Scale,
} from 'lucide-react';
import { ExcelService, type ImportPreviewRow } from '../../services/excelService';
import type { Animal, Lot, Pasture } from '../../types/animal';
import type { HealthRecord, WeightRecord } from '../../types/production';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { computeWeightMetrics } from '../../services/productionAnalytics';
import { generateId } from '../../utils/id';

interface BulkManagerModalProps {
  lots: Lot[];
  animals?: Animal[];
  pastures?: Pasture[];
  currentFarmId?: string;
  onClose: () => void;
  onImportCompleted: (count: number) => void;
  onBatchCompleted?: () => void;
}

export const BulkManagerModal: React.FC<BulkManagerModalProps> = ({
  lots,
  animals = [],
  pastures = [],
  currentFarmId = 'farm-1',
  onClose,
  onImportCompleted,
  onBatchCompleted,
}) => {
  const [activeTab, setActiveTab] = useState<'batch' | 'excel' | 'events'>(
    animals.length > 0 ? 'batch' : 'excel'
  );

  // Historical event import state
  const [eventKind, setEventKind] = useState<'weights' | 'milkings'>('weights');
  const [eventRows, setEventRows] = useState<
    Array<{
      earTagCode: string;
      animalId?: string;
      date: string;
      value: number;
      secondary?: string | number;
      tertiary?: number;
      isValid: boolean;
      error?: string;
    }>
  >([]);
  const eventFileRef = useRef<HTMLInputElement>(null);

  // Batch operation state
  const [batchFilterLotId, setBatchFilterLotId] = useState<string>('all');
  const [batchAction, setBatchAction] = useState<'health' | 'move' | 'weigh'>('health');
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [batchDate, setBatchDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [batchResultMsg, setBatchResultMsg] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);

  // Batch Health fields
  const [healthType, setHealthType] = useState<'vaccine' | 'antiparasitic' | 'treatment'>('vaccine');
  const [treatmentName, setTreatmentName] = useState('');
  const [dosage, setDosage] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [milkWithdrawalDays, setMilkWithdrawalDays] = useState('0');
  const [meatWithdrawalDays, setMeatWithdrawalDays] = useState('0');
  const [vetName, setVetName] = useState('');

  // Batch Move fields
  const [destLotId, setDestLotId] = useState('');
  const [destPastureId, setDestPastureId] = useState('');
  const [moveReason, setMoveReason] = useState('Rotación / reubicación por lote');

  // Batch Weigh inputs
  const [batchWeights, setBatchWeights] = useState<Record<string, { weight: string; bcs: string }>>({});

  // Excel import state
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [selectedLotId, setSelectedLotId] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [importedSuccessCount, setImportedSuccessCount] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const targetFarmId = currentFarmId && currentFarmId !== 'all' ? currentFarmId : 'farm-1';

  const activeAnimals = useMemo(
    () =>
      animals.filter(
        a =>
          a.status === 'active' &&
          (batchFilterLotId === 'all' || a.lotId === batchFilterLotId)
      ),
    [animals, batchFilterLotId]
  );

  const selectedAnimals = useMemo(
    () => activeAnimals.filter(a => !excludedIds.has(a.id)),
    [activeAnimals, excludedIds]
  );

  const toggleAnimalSelection = (id: string) => {
    setExcludedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addDaysIso = (baseIso: string, days: number): string | undefined => {
    if (!days || days <= 0) return undefined;
    const d = new Date(`${baseIso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().split('T')[0];
  };

  const handleRunBatchHealth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!treatmentName.trim()) {
      alert('Indica el nombre del biológico o medicamento.');
      return;
    }
    if (selectedAnimals.length === 0) return;

    setBatchBusy(true);
    try {
      const milkDays = Number(milkWithdrawalDays) || 0;
      const meatDays = Number(meatWithdrawalDays) || 0;
      const safeMilkDate = addDaysIso(batchDate, milkDays);
      const safeMeatDate = addDaysIso(batchDate, meatDays);
      const now = Date.now();

      for (const animal of selectedAnimals) {
        const rec: HealthRecord = {
          id: generateId('hlt'),
          farmId: animal.farmId,
          animalId: animal.id,
          date: batchDate,
          type: healthType,
          treatmentName: treatmentName.trim(),
          batchNumber: batchNumber.trim() || undefined,
          doseAmount: dosage.trim() ? Number.parseFloat(dosage) || undefined : undefined,
          withdrawalDaysMilk: milkDays,
          withdrawalDaysMeat: meatDays,
          safeMilkDate,
          safeMeatDate,
          veterinarianName: vetName.trim() || undefined,
          notes: dosage.trim() ? `Aplicación grupal por lote (dosis: ${dosage.trim()})` : 'Aplicación grupal por lote',
          createdAt: now,
        };
        await saveEntityWithOutbox(db.healthRecords, 'health', 'create', rec);
      }

      setBatchResultMsg(
        `Se registró "${treatmentName.trim()}" en ${selectedAnimals.length} animales correctamente.`
      );
      setTreatmentName('');
      onBatchCompleted?.();
    } finally {
      setBatchBusy(false);
    }
  };

  const handleRunBatchMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destLotId && !destPastureId) {
      alert('Selecciona un lote o potrero de destino.');
      return;
    }
    if (selectedAnimals.length === 0) return;

    setBatchBusy(true);
    try {
      const now = Date.now();
      for (const animal of selectedAnimals) {
        const nextHistory = [...(animal.locationHistory || [])];
        if (nextHistory.length > 0 && !nextHistory[nextHistory.length - 1].exitDate) {
          nextHistory[nextHistory.length - 1] = {
            ...nextHistory[nextHistory.length - 1],
            exitDate: batchDate,
          };
        }
        nextHistory.push({
          farmId: animal.farmId,
          lotId: destLotId || animal.lotId,
          pastureId: destPastureId || animal.pastureId,
          entryDate: batchDate,
          reason: moveReason.trim() || 'Traslado grupal',
        });

        await saveEntityWithOutbox(db.animals, 'animal', 'update', {
          ...animal,
          lotId: destLotId || animal.lotId,
          pastureId: destPastureId || animal.pastureId,
          locationHistory: nextHistory,
          updatedAt: now,
          version: (animal.version || 1) + 1,
        });
      }

      setBatchResultMsg(`Traslado aplicado a ${selectedAnimals.length} animales.`);
      onBatchCompleted?.();
    } finally {
      setBatchBusy(false);
    }
  };

  const handleRunBatchWeigh = async (e: React.FormEvent) => {
    e.preventDefault();
    const entries = selectedAnimals
      .map(animal => ({
        animal,
        weightVal: Number(batchWeights[animal.id]?.weight),
        bcsVal: batchWeights[animal.id]?.bcs ? Number(batchWeights[animal.id]?.bcs) : undefined,
      }))
      .filter(row => Number.isFinite(row.weightVal) && row.weightVal > 0);

    if (entries.length === 0) {
      alert('Ingresa al menos un peso válido (> 0 kg) en la manga.');
      return;
    }

    setBatchBusy(true);
    try {
      const now = Date.now();
      for (const { animal, weightVal, bcsVal } of entries) {
        const prevWeights = await db.weightRecords
          .where('animalId')
          .equals(animal.id)
          .toArray();
        const metrics = computeWeightMetrics(
          [
            ...prevWeights,
            {
              id: 'tmp',
              farmId: animal.farmId,
              animalId: animal.id,
              date: batchDate,
              weightKg: weightVal,
              source: 'manual',
              createdAt: now,
            },
          ],
          animal.targetSaleWeightKg
        );
        const latestPointAdg = metrics.points[metrics.points.length - 1]?.adgKg;

        const rec: WeightRecord = {
          id: generateId('wgt'),
          farmId: animal.farmId,
          animalId: animal.id,
          date: batchDate,
          weightKg: weightVal,
          milestone: 'periodico',
          bodyConditionScore: bcsVal,
          bodyConditionScale: bcsVal ? '1-5' : undefined,
          averageDailyGainKg: latestPointAdg,
          source: 'manual',
          notes: 'Pesaje masivo en manga por lote',
          createdAt: now,
        };
        await saveEntityWithOutbox(db.weightRecords, 'weight', 'create', rec);
        await saveEntityWithOutbox(db.animals, 'animal', 'update', {
          ...animal,
          currentWeightKg: weightVal,
          updatedAt: now,
          version: (animal.version || 1) + 1,
        });
      }

      setBatchResultMsg(`Se guardaron ${entries.length} pesajes en manga correctamente.`);
      setBatchWeights({});
      onBatchCompleted?.();
    } finally {
      setBatchBusy(false);
    }
  };

  const handleDownloadTemplate = async () => {
    const blob = await ExcelService.generateTemplate();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Plantilla_Importacion_Ganado.xlsx';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    try {
      const rows = await ExcelService.parseSpreadsheet(file, targetFarmId);
      setPreviewRows(rows);
    } catch {
      alert('Error al leer el archivo Excel/CSV. Verifica el formato.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCommit = async () => {
    setIsProcessing(true);
    try {
      const count = await ExcelService.commitImport(
        previewRows,
        targetFarmId,
        selectedLotId || undefined
      );
      setImportedSuccessCount(count);
      onImportCompleted(count);
    } catch {
      alert('Error al guardar los registros importados.');
    } finally {
      setIsProcessing(false);
    }
  };

  const validCount = previewRows.filter(r => r.isValid).length;
  const invalidCount = previewRows.length - validCount;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#FFFDF9] rounded-[20px] max-w-4xl w-full shadow-2xl border border-[#E8E0D0] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E8E0D0] flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#EEF4E3] text-[#2F5D3A] flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#173B33]">
                Operaciones Masivas y Carga por Lote
              </h2>
              <p className="text-xs text-[#6B7A74]">
                Vacunación grupal, traslados de potrero, pesaje en manga o importación Excel
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-xl text-[#6B7A74] hover:text-[#173B33] hover:bg-[#FAF6EF] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-3 bg-[#FAF6EF] border-b border-[#E8E0D0] flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('batch')}
            className={`px-4 py-2 text-xs font-bold rounded-t-xl border-b-2 transition-colors ${
              activeTab === 'batch'
                ? 'border-[#0F3D36] text-[#0F3D36] bg-[#FFFDF9]'
                : 'border-transparent text-[#6B7A74] hover:text-[#173B33]'
            }`}
          >
            Operación por Lote ({selectedAnimals.length} cab.)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('excel')}
            className={`px-4 py-2 text-xs font-bold rounded-t-xl border-b-2 transition-colors ${
              activeTab === 'excel'
                ? 'border-[#0F3D36] text-[#0F3D36] bg-[#FFFDF9]'
                : 'border-transparent text-[#6B7A74] hover:text-[#173B33]'
            }`}
          >
            Importar Animales Excel
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('events')}
            className={`px-4 py-2 text-xs font-bold rounded-t-xl border-b-2 transition-colors ${
              activeTab === 'events'
                ? 'border-[#0F3D36] text-[#0F3D36] bg-[#FFFDF9]'
                : 'border-transparent text-[#6B7A74] hover:text-[#173B33]'
            }`}
          >
            Importar Eventos (Leche/Pesajes)
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-6 flex-1 overflow-y-auto space-y-5 text-xs">
          {activeTab === 'events' ? (
            <div className="space-y-4">
              {batchResultMsg && (
                <div className="p-3 rounded-[12px] bg-[#EEF4E3] border border-[#C5D9A3] text-[#2F5D3A] font-semibold">
                  {batchResultMsg}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-[14px] bg-[#FAF6EF] border border-[#E8E0D0]">
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Tipo de evento histórico</label>
                  <select
                    value={eventKind}
                    onChange={e => {
                      setEventKind(e.target.value as 'weights' | 'milkings');
                      setEventRows([]);
                    }}
                    className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                  >
                    <option value="weights">Pesajes históricos (Kg)</option>
                    <option value="milkings">Ordeños históricos (Litros)</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={async () => {
                      const blob = await ExcelService.generateHistoricalEventsTemplate(eventKind);
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `Plantilla_${eventKind}.xlsx`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="w-full py-2 px-3 rounded-[10px] bg-[#FFFDF9] border border-[#E8E0D0] font-bold text-[#173B33]"
                  >
                    Descargar plantilla
                  </button>
                </div>
                <div className="flex items-end">
                  <input
                    ref={eventFileRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={async e => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const parsed = await ExcelService.parseHistoricalEventsSpreadsheet(f, eventKind, animals);
                      setEventRows(parsed);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => eventFileRef.current?.click()}
                    className="w-full py-2 px-3 rounded-[10px] bg-[#0F3D36] text-[#FFFDF9] font-bold"
                  >
                    Subir Excel de eventos
                  </button>
                </div>
              </div>
              {eventRows.length > 0 && (
                <div className="space-y-2">
                  <div className="max-h-56 overflow-y-auto border border-[#E8E0D0] rounded-[12px]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAF6EF] border-b border-[#E8E0D0]">
                        <tr>
                          <th className="py-2 px-3">Estado</th>
                          <th className="py-2 px-3">Chapeta</th>
                          <th className="py-2 px-3">Fecha</th>
                          <th className="py-2 px-3">Valor ({eventKind === 'weights' ? 'kg' : 'L'})</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8E0D0]">
                        {eventRows.map((r, i) => (
                          <tr key={i} className={r.isValid ? '' : 'bg-rose-50'}>
                            <td className="py-1.5 px-3">{r.isValid ? '✓' : r.error}</td>
                            <td className="py-1.5 px-3 font-bold">{r.earTagCode}</td>
                            <td className="py-1.5 px-3">{r.date}</td>
                            <td className="py-1.5 px-3">{r.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={async () => {
                        const savedCount = await ExcelService.commitHistoricalEventsImport(
                          eventRows,
                          eventKind,
                          targetFarmId
                        );
                        setBatchResultMsg(`Se importaron ${savedCount} registros históricos.`);
                        setEventRows([]);
                        onBatchCompleted?.();
                      }}
                      className="px-4 py-2 rounded-[10px] bg-[#C8602F] text-[#FFFDF9] font-bold"
                    >
                      Confirmar importación ({eventRows.filter(r => r.isValid).length})
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'batch' ? (
            <>
              {batchResultMsg && (
                <div className="p-3 rounded-[12px] bg-[#EEF4E3] border border-[#C5D9A3] text-[#2F5D3A] font-semibold flex items-center justify-between">
                  <span>{batchResultMsg}</span>
                  <button type="button" onClick={() => setBatchResultMsg(null)}>
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Lot + Action Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-[14px] bg-[#FAF6EF] border border-[#E8E0D0]">
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Filtrar lote del predio</label>
                  <select
                    value={batchFilterLotId}
                    onChange={e => {
                      setBatchFilterLotId(e.target.value);
                      setExcludedIds(new Set());
                    }}
                    className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                  >
                    <option value="all">Todos los activos ({animals.filter(a => a.status === 'active').length})</option>
                    {lots.map(l => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Fecha de ejecución</label>
                  <input
                    type="date"
                    value={batchDate}
                    onChange={e => setBatchDate(e.target.value)}
                    className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Acción grupal</label>
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      { id: 'health' as const, label: 'Sanidad', icon: Syringe },
                      { id: 'move' as const, label: 'Traslado', icon: ArrowRightLeft },
                      { id: 'weigh' as const, label: 'Pesaje', icon: Scale },
                    ].map(op => {
                      const Icon = op.icon;
                      return (
                        <button
                          key={op.id}
                          type="button"
                          onClick={() => setBatchAction(op.id)}
                          className={`py-2 px-1.5 rounded-[9px] font-bold flex items-center justify-center gap-1 border ${
                            batchAction === op.id
                              ? 'bg-[#0F3D36] text-[#FFFDF9] border-[#0F3D36]'
                              : 'bg-[#FFFDF9] text-[#173B33] border-[#E8E0D0]'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{op.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Animal checkboxes */}
              {batchAction !== 'weigh' && (
                <div className="p-3 rounded-[14px] border border-[#E8E0D0] bg-[#FFFDF9] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#173B33]">
                      Animales seleccionados ({selectedAnimals.length} de {activeAnimals.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setExcludedIds(
                          excludedIds.size > 0 ? new Set() : new Set(activeAnimals.map(a => a.id))
                        )
                      }
                      className="text-[11px] font-semibold text-[#0F3D36] hover:underline"
                    >
                      {excludedIds.size > 0 ? 'Seleccionar todos' : 'Desmarcar todos'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {activeAnimals.map(a => {
                      const checked = !excludedIds.has(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => toggleAnimalSelection(a.id)}
                          className={`px-2.5 py-1 rounded-[8px] border text-[11px] font-semibold transition-colors ${
                            checked
                              ? 'bg-[#EEF4E3] border-[#9BB677] text-[#173B33]'
                              : 'bg-[#FAF6EF] border-[#E8E0D0] text-[#6B7A74] line-through'
                          }`}
                        >
                          {a.earTagCode} {a.name ? `· ${a.name}` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Action Forms */}
              {batchAction === 'health' && (
                <form onSubmit={handleRunBatchHealth} className="p-4 rounded-[16px] bg-[#FAF6EF] border border-[#E8E0D0] space-y-3">
                  <h3 className="font-bold text-[#173B33]">Vacunación o desparasitación grupal</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-semibold mb-1">Tipo</label>
                      <select
                        value={healthType}
                        onChange={e => setHealthType(e.target.value as typeof healthType)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      >
                        <option value="vaccine">Vacuna (aftosa, brucelosis, etc.)</option>
                        <option value="antiparasitic">Desparasitante / Baño</option>
                        <option value="treatment">Tratamiento / Vitaminas</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Producto / Biológico *</label>
                      <input
                        type="text"
                        value={treatmentName}
                        onChange={e => setTreatmentName(e.target.value)}
                        placeholder="Ej: Aftosa + Rabia / Ivermectina"
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Dosis y Lote producto</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          value={dosage}
                          onChange={e => setDosage(e.target.value)}
                          placeholder="Ej: 2 ml"
                          className="px-2 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                        />
                        <input
                          type="text"
                          value={batchNumber}
                          onChange={e => setBatchNumber(e.target.value)}
                          placeholder="Lote ICA"
                          className="px-2 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-semibold mb-1">Retiro leche (días)</label>
                      <input
                        type="number"
                        min="0"
                        value={milkWithdrawalDays}
                        onChange={e => setMilkWithdrawalDays(e.target.value)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Retiro carne (días)</label>
                      <input
                        type="number"
                        min="0"
                        value={meatWithdrawalDays}
                        onChange={e => setMeatWithdrawalDays(e.target.value)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Responsable / Veterinario</label>
                      <input
                        type="text"
                        value={vetName}
                        onChange={e => setVetName(e.target.value)}
                        placeholder="Nombre"
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={batchBusy || selectedAnimals.length === 0}
                      className="px-4 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] disabled:opacity-50 text-[#FFFDF9] font-bold"
                    >
                      Aplicar a {selectedAnimals.length} animales
                    </button>
                  </div>
                </form>
              )}

              {batchAction === 'move' && (
                <form onSubmit={handleRunBatchMove} className="p-4 rounded-[16px] bg-[#FAF6EF] border border-[#E8E0D0] space-y-3">
                  <h3 className="font-bold text-[#173B33]">Traslado grupal de lote o potrero</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-semibold mb-1">Lote destino</label>
                      <select
                        value={destLotId}
                        onChange={e => setDestLotId(e.target.value)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      >
                        <option value="">Mantener lote actual</option>
                        {lots.map(l => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Potrero destino</label>
                      <select
                        value={destPastureId}
                        onChange={e => setDestPastureId(e.target.value)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      >
                        <option value="">Mantener potrero actual</option>
                        {pastures.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Motivo</label>
                      <input
                        type="text"
                        value={moveReason}
                        onChange={e => setMoveReason(e.target.value)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={batchBusy || selectedAnimals.length === 0}
                      className="px-4 py-2 rounded-[10px] bg-[#0F3D36] hover:bg-[#173B33] disabled:opacity-50 text-[#FFFDF9] font-bold"
                    >
                      Trasladar {selectedAnimals.length} animales
                    </button>
                  </div>
                </form>
              )}

              {batchAction === 'weigh' && (
                <form onSubmit={handleRunBatchWeigh} className="space-y-3">
                  <div className="border border-[#E8E0D0] rounded-[14px] overflow-hidden max-h-64 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAF6EF] border-b border-[#E8E0D0] text-[#6B7A74] font-bold">
                        <tr>
                          <th className="py-2 px-3">Chapeta</th>
                          <th className="py-2 px-3">Nombre</th>
                          <th className="py-2 px-3">Peso ant.</th>
                          <th className="py-2 px-3">Nuevo peso (kg)</th>
                          <th className="py-2 px-3">CC (1-5)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8E0D0]">
                        {activeAnimals.map(a => (
                          <tr key={a.id}>
                            <td className="py-2 px-3 font-mono font-bold text-[#173B33]">{a.earTagCode}</td>
                            <td className="py-2 px-3 text-[#6B7A74]">{a.name || '—'}</td>
                            <td className="py-2 px-3 tabular-nums">{a.currentWeightKg ? `${a.currentWeightKg} kg` : '—'}</td>
                            <td className="py-1.5 px-3">
                              <input
                                type="number"
                                step="0.5"
                                min="1"
                                value={batchWeights[a.id]?.weight || ''}
                                onChange={e =>
                                  setBatchWeights(prev => ({
                                    ...prev,
                                    [a.id]: { weight: e.target.value, bcs: prev[a.id]?.bcs || '' },
                                  }))
                                }
                                placeholder="kg"
                                className="w-24 px-2 py-1 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                              />
                            </td>
                            <td className="py-1.5 px-3">
                              <input
                                type="number"
                                step="0.25"
                                min="1"
                                max="5"
                                value={batchWeights[a.id]?.bcs || ''}
                                onChange={e =>
                                  setBatchWeights(prev => ({
                                    ...prev,
                                    [a.id]: { weight: prev[a.id]?.weight || '', bcs: e.target.value },
                                  }))
                                }
                                placeholder="Ej: 3.5"
                                className="w-20 px-2 py-1 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={batchBusy}
                      className="px-4 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] disabled:opacity-50 text-[#FFFDF9] font-bold"
                    >
                      Guardar pesajes de manga
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : importedSuccessCount !== null ? (
            <div className="text-center py-12 space-y-3">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center">
                <Check className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-medium text-[#173B33]">Importación completada</h3>
              <p className="text-sm text-gray-600 max-w-md mx-auto">
                Se han añadido <span className="font-bold text-emerald-700">{importedSuccessCount} animales</span> al inventario de la finca con sus chapetas y razas registrados.
              </p>
              <button
                onClick={onClose}
                className="mt-4 px-6 py-2.5 text-xs font-bold rounded-xl bg-ranch-600 hover:bg-ranch-700 text-white shadow-xs"
              >
                Cerrar y Ver Inventario
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200/80 flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-gray-900 flex items-center space-x-1.5">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      <span>1. Descargar Plantilla Oficial</span>
                    </h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Plantilla preformateada en Excel con columnas y ejemplos
                    </p>
                  </div>
                  <button
                    onClick={handleDownloadTemplate}
                    className="inline-flex items-center px-3 py-2 text-xs font-bold rounded-xl bg-white hover:bg-gray-100 text-gray-800 border border-gray-300 shadow-2xs transition-colors shrink-0 ml-2"
                  >
                    <Download className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                    Plantilla .xlsx
                  </button>
                </div>

                <div className="p-4 bg-ranch-50/60 rounded-2xl border border-ranch-200/60 flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-ranch-900 flex items-center space-x-1.5">
                      <Upload className="w-4 h-4 text-ranch-600" />
                      <span>2. Seleccionar Archivo Relleno</span>
                    </h3>
                    <p className="text-[11px] text-ranch-700/80 mt-0.5">Soporta archivos .xlsx, .xls y .csv</p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isProcessing}
                    className="inline-flex items-center px-3.5 py-2 text-xs font-bold rounded-xl bg-ranch-600 hover:bg-ranch-700 text-white shadow-xs transition-colors shrink-0 ml-2"
                  >
                    {isProcessing ? 'Leyendo...' : 'Subir Archivo'}
                  </button>
                </div>
              </div>

              {previewRows.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2 text-xs">
                      <span className="font-bold text-gray-800">Vista Previa de Carga:</span>
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full font-bold">
                        {validCount} válidos
                      </span>
                      {invalidCount > 0 && (
                        <span className="px-2 py-0.5 bg-red-100 text-red-800 rounded-full font-bold">
                          {invalidCount} con errores
                        </span>
                      )}
                    </div>

                    <div className="flex items-center space-x-2 text-xs">
                      <span className="text-gray-500 font-medium">Asignar lote a todos:</span>
                      <select
                        value={selectedLotId}
                        onChange={e => setSelectedLotId(e.target.value)}
                        className="px-2.5 py-1 bg-gray-50 border border-gray-200 rounded-lg font-medium"
                      >
                        <option value="">Sin lote específico</option>
                        {lots.map(l => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="border border-gray-200 rounded-2xl overflow-hidden max-h-60 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-50 border-b border-gray-200 font-semibold text-gray-500 uppercase sticky top-0">
                        <tr>
                          <th className="py-2.5 px-3">Estado</th>
                          <th className="py-2.5 px-3">Chapeta</th>
                          <th className="py-2.5 px-3">Nombre</th>
                          <th className="py-2.5 px-3">Sexo</th>
                          <th className="py-2.5 px-3">Raza</th>
                          <th className="py-2.5 px-3">Etapa</th>
                          <th className="py-2.5 px-3">Propósito</th>
                          <th className="py-2.5 px-3 text-right">Peso (Kg)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {previewRows.map((row, idx) => (
                          <tr key={idx} className={row.isValid ? 'hover:bg-gray-50' : 'bg-red-50/50'}>
                            <td className="py-2 px-3">
                              {row.isValid ? (
                                <CheckCircle className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <span title={row.errors.join(', ')}>
                                  <AlertCircle className="w-4 h-4 text-red-600" />
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-bold text-gray-900">{row.earTagCode}</td>
                            <td className="py-2 px-3 text-gray-700">{row.name || '—'}</td>
                            <td className="py-2 px-3 capitalize">{row.gender}</td>
                            <td className="py-2 px-3 text-gray-600">{row.breedName}</td>
                            <td className="py-2 px-3 capitalize">{row.currentStage}</td>
                            <td className="py-2 px-3 capitalize">{row.purpose}</td>
                            <td className="py-2 px-3 text-right font-medium">{row.currentWeightKg || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {activeTab === 'excel' && importedSuccessCount === null && (
          <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
            <span className="text-xs text-gray-500">
              {validCount > 0 ? `Listo para importar ${validCount} animales a la base de datos local` : 'Sube un archivo para comenzar'}
            </span>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold rounded-xl text-gray-600 hover:bg-gray-200 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={validCount === 0 || isProcessing}
                onClick={handleCommit}
                className="px-5 py-2 text-xs font-bold rounded-xl bg-ranch-600 hover:bg-ranch-700 disabled:opacity-40 text-white shadow-xs transition-colors"
              >
                {isProcessing ? 'Guardando...' : `Confirmar e Importar (${validCount})`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
