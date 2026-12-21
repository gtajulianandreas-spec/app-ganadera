import React, { useState, useMemo, useEffect } from 'react';
import { 
  HeartPulse, 
  Plus, 
  Calendar, 
  AlertTriangle, 
  ShieldAlert, 
  CheckCircle2, 
  Syringe, 
  Clock, 
  FileText,
  MapPin,
  ExternalLink,
  Loader2,
  FileSpreadsheet,
  CalendarCheck,
  ShieldBan,
  Package,
  Check,
  Trash2,
  X,
} from 'lucide-react';
import type { HealthRecord, DoseUnit } from '../../types/production';
import type { Animal } from '../../types/animal';
import type { HealthSchedule, InventoryItem } from '../../types/operations';
import { db } from '../../db';
import { saveEntityWithOutbox, softDeleteEntityWithOutbox } from '../../db/mutations';
import { GpsService, type GpsCoordinateResult } from '../../services/gpsService';
import { calculateMultiDayWithdrawalDate } from '../../services/calculatorsEngine';
import { applyInventoryMovement } from '../../services/inventoryService';
import { generateId } from '../../utils/id';
import { formatSaveError } from '../../utils/saveError';
import { readLastPref, saveLastPref } from '../../utils/formPrefs';
import { useToast } from '../../context/ToastContext';
import { AnimalSelect } from '../common/AnimalSelect';

interface HealthRecordsViewProps {
  healthRecords: HealthRecord[];
  animals: Animal[];
  inventoryItems?: InventoryItem[];
  healthSchedules?: HealthSchedule[];
  currentFarmId?: string;
  onRefresh: () => void;
}

export const HealthRecordsView: React.FC<HealthRecordsViewProps> = ({
  healthRecords,
  animals,
  inventoryItems = [],
  healthSchedules = [],
  currentFarmId = 'farm-1',
  onRefresh
}) => {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<'records' | 'schedules' | 'quarantine'>('records');
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedAnimalId, setSelectedAnimalId] = useState<string>(animals[0]?.id || '');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [type, setType] = useState<HealthRecord['type']>('vaccine');
  const [treatmentName, setTreatmentName] = useState('');
  const [clinicalSigns, setClinicalSigns] = useState('');
  const [frequencyHours, setFrequencyHours] = useState('24');
  const [durationDays, setDurationDays] = useState('1');
  const [doseAmount, setDoseAmount] = useState('2.0');
  const [doseUnit, setDoseUnit] = useState<DoseUnit>('ml');
  const [route, setRoute] = useState<HealthRecord['administrationRoute']>('subcutaneous');
  const [batchNumber, setBatchNumber] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [vetName, setVetName] = useState(() => readLastPref('vet_name'));
  const [withdrawalMilk, setWithdrawalMilk] = useState('0');
  const [withdrawalMeat, setWithdrawalMeat] = useState('0');
  const [withdrawalUnknown, setWithdrawalUnknown] = useState(false);
  const [selectedInventoryId, setSelectedInventoryId] = useState('');
  const [inventoryDeductQty, setInventoryDeductQty] = useState('1');
  const [labSampleType, setLabSampleType] = useState('');
  const [labResultSummary, setLabResultSummary] = useState('');
  const [welfareScore, setWelfareScore] = useState('5');
  const [diagnosis, setDiagnosis] = useState('');
  const [mastitisType, setMastitisType] = useState<'clinica' | 'subclinica'>('clinica');
  const [affectedQuarters, setAffectedQuarters] = useState({
    leftFront: false,
    rightFront: false,
    leftRear: false,
    rightRear: false,
  });
  const [cost, setCost] = useState('');
  const [notes, setNotes] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [formError, setFormError] = useState<string | null>(null);
  const [quarError, setQuarError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [voidingId, setVoidingId] = useState<string | null>(null);

  // Sync animal selectors when Dexie loads or farm switches
  useEffect(() => {
    if (!selectedAnimalId || !animals.some(a => a.id === selectedAnimalId)) {
      setSelectedAnimalId(animals[0]?.id || '');
    }
  }, [animals, selectedAnimalId]);

  // Schedule form state
  const [schName, setSchName] = useState('');
  const [schType, setSchType] = useState<HealthSchedule['type']>('vaccine');
  const [schCategory, setSchCategory] = useState('Todo el hato');
  const [schIntervalDays, setSchIntervalDays] = useState('180');
  const [schNextDate, setSchNextDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [schProduct, setSchProduct] = useState('');

  // Quarantine form state
  const [quarAnimalId, setQuarAnimalId] = useState<string>(animals.find(a => a.status === 'active')?.id || '');
  const [quarReason, setQuarReason] = useState('Ingreso externo / aislamiento preventivo');

  useEffect(() => {
    const activeAnimals = animals.filter(a => a.status === 'active');
    if (!quarAnimalId || !activeAnimals.some(a => a.id === quarAnimalId)) {
      setQuarAnimalId(activeAnimals[0]?.id || '');
    }
  }, [animals, quarAnimalId]);

  // GPS state
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsLocation, setGpsLocation] = useState<GpsCoordinateResult | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const animalMap = useMemo(() => new Map(animals.map(a => [a.id, a])), [animals]);
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  // Calculate active withdrawal restrictions (including unknown withdrawal lock)
  const activeMilkWithdrawals = useMemo(() => {
    return healthRecords.filter(
      r => (r.withdrawalUnknown && r.episodeStatus !== 'closed') || (r.safeMilkDate && r.safeMilkDate >= todayStr)
    );
  }, [healthRecords, todayStr]);

  const activeMeatWithdrawals = useMemo(() => {
    return healthRecords.filter(
      r => (r.withdrawalUnknown && r.episodeStatus !== 'closed') || (r.safeMeatDate && r.safeMeatDate >= todayStr)
    );
  }, [healthRecords, todayStr]);

  const quarantinedAnimals = useMemo(
    () => animals.filter(a => a.status === 'quarantined'),
    [animals]
  );

  const medicalInventoryItems = useMemo(
    () => inventoryItems.filter(i => i.category === 'medicine' || i.category === 'vaccine' || i.category === 'supplement'),
    [inventoryItems]
  );

  const handleCaptureGps = async () => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      const loc = await GpsService.getCurrentLocation();
      setGpsLocation(loc);
    } catch (err: any) {
      setGpsError(err.message || 'Error al obtener GPS');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const selectedAnimal = animalMap.get(selectedAnimalId);
    if (!selectedAnimal) {
      setFormError('Selecciona un animal válido antes de guardar el evento sanitario.');
      return;
    }
    if (!treatmentName.trim()) {
      setFormError('Ingresa el nombre del tratamiento o vacuna.');
      return;
    }

    const milkDays = withdrawalUnknown ? 0 : parseInt(withdrawalMilk, 10) || 0;
    const meatDays = withdrawalUnknown ? 0 : parseInt(withdrawalMeat, 10) || 0;
    const parsedDuration = Math.max(1, parseInt(durationDays, 10) || 1);
    const parsedFreq = parseInt(frequencyHours, 10) || undefined;

    const safeMilkDate = withdrawalUnknown
      ? undefined
      : calculateMultiDayWithdrawalDate(date, parsedDuration, milkDays);
    const safeMeatDate = withdrawalUnknown
      ? undefined
      : calculateMultiDayWithdrawalDate(date, parsedDuration, meatDays);

    const parsedDose = doseAmount ? parseFloat(doseAmount) : undefined;
    const recordId = generateId('hlt');
    const parsedInvQty = Number(inventoryDeductQty) || 0;
    const resolvedFarmId =
      selectedAnimal.farmId || (currentFarmId && currentFarmId !== 'all' ? currentFarmId : 'farm-1');

    setIsSaving(true);
    try {
      if (selectedInventoryId && parsedInvQty > 0) {
        const invItem = inventoryItems.find(i => i.id === selectedInventoryId);
        if (invItem) {
          const res = applyInventoryMovement(invItem, {
            id: generateId('mov'),
            date,
            type: 'out',
            quantity: parsedInvQty,
            referenceId: recordId,
            notes: `Aplicación sanitaria a ${selectedAnimal.earTagCode || selectedAnimalId}`,
          });
          if (res.applied) {
            await saveEntityWithOutbox(db.inventoryItems, 'inventory', 'update', {
              ...res.item,
              version: (invItem.version || 1) + 1,
            });
          }
        }
      }

      const record: HealthRecord = {
        id: recordId,
        farmId: resolvedFarmId,
        animalId: selectedAnimalId,
        date,
        type,
        treatmentName: treatmentName.trim(),
        diagnosis: diagnosis.trim() || undefined,
        clinicalSigns: clinicalSigns.trim() || undefined,
        episodeStatus: 'open',
        batchNumber: batchNumber.trim() || undefined,
        expirationDate: expirationDate || undefined,
        doseAmount: parsedDose,
        doseUnit,
        doseMl: doseUnit === 'ml' || doseUnit === 'cc' ? parsedDose : undefined,
        frequencyHours: parsedFreq,
        durationDays: parsedDuration,
        administrationRoute: route,
        veterinarianName: vetName.trim() || undefined,
        mastitisType: type === 'mastitis' ? mastitisType : undefined,
        affectedQuarters:
          type === 'mastitis' && Object.values(affectedQuarters).some(Boolean)
            ? { ...affectedQuarters }
            : undefined,
        withdrawalDaysMilk: milkDays,
        withdrawalDaysMeat: meatDays,
        withdrawalUnknown,
        safeMilkDate,
        safeMeatDate,
        inventoryItemId: selectedInventoryId || undefined,
        inventoryDeductedQty: selectedInventoryId && parsedInvQty > 0 ? parsedInvQty : undefined,
        labSampleType: type === 'lab_exam' ? labSampleType.trim() || undefined : undefined,
        labResultSummary: type === 'lab_exam' ? labResultSummary.trim() || undefined : undefined,
        welfareScore: type === 'welfare' ? Number(welfareScore) || undefined : undefined,
        cost: cost ? parseFloat(cost) : undefined,
        gpsCoordinates: gpsLocation ? { latitude: gpsLocation.latitude, longitude: gpsLocation.longitude } : undefined,
        notes: notes.trim() || undefined,
        createdAt: Date.now()
      };

      await saveEntityWithOutbox(db.healthRecords, 'health', 'create', record);
      if (vetName.trim()) {
        saveLastPref('vet_name', vetName.trim());
      }
      setTreatmentName('');
      setBatchNumber('');
      setCost('');
      setShowAddModal(false);
      setGpsLocation(null);
      setWithdrawalUnknown(false);
      setSelectedInventoryId('');
      setClinicalSigns('');
      showToast('Registro sanitario guardado correctamente.');
      onRefresh();
    } catch (err) {
      console.error('[HEALTH SAVE ERROR]', err);
      setFormError(formatSaveError(err, 'No se pudo guardar el registro sanitario. Intenta de nuevo.'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleCloseEpisode = async (record: HealthRecord) => {
    await saveEntityWithOutbox(db.healthRecords, 'health', 'update', {
      ...record,
      episodeStatus: 'closed',
      closedDate: todayStr,
    });
    onRefresh();
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schName.trim()) return;
    const targetFarm = currentFarmId !== 'all' ? currentFarmId : animals[0]?.farmId || 'farm-1';
    const item: HealthSchedule = {
      id: generateId('sch'),
      farmId: targetFarm,
      name: schName.trim(),
      type: schType,
      targetCategory: schCategory.trim() || 'Todo el hato',
      intervalDays: Math.max(1, parseInt(schIntervalDays, 10) || 180),
      nextDueDate: schNextDate,
      productSuggestion: schProduct.trim() || undefined,
      active: true,
      updatedAt: Date.now(),
    };
    try {
      await saveEntityWithOutbox(db.healthSchedules, 'health_schedule', 'create', {
        ...item,
        version: 1,
      });
      setSchName('');
      setSchProduct('');
      showToast('Jornada sanitaria programada.');
      onRefresh();
    } catch (err) {
      showToast(formatSaveError(err, 'No se pudo programar la jornada sanitaria.'), 'error');
    }
  };

  const handleApplyPresetSchedule = async (preset: {
    name: string;
    type: HealthSchedule['type'];
    targetCategory: string;
    intervalDays: number;
    productSuggestion: string;
  }) => {
    const targetFarm = currentFarmId !== 'all' ? currentFarmId : animals[0]?.farmId || 'farm-1';
    const d = new Date(`${todayStr}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 7);
    try {
      await saveEntityWithOutbox(db.healthSchedules, 'health_schedule', 'create', {
        id: generateId('sch'),
        farmId: targetFarm,
        name: preset.name,
        type: preset.type,
        targetCategory: preset.targetCategory,
        intervalDays: preset.intervalDays,
        nextDueDate: d.toISOString().split('T')[0],
        productSuggestion: preset.productSuggestion,
        active: true,
        updatedAt: Date.now(),
        version: 1,
      });
      showToast(`Protocolo "${preset.name}" agregado al calendario.`);
      onRefresh();
    } catch (err) {
      showToast(formatSaveError(err, 'No se pudo agregar el protocolo.'), 'error');
    }
  };

  const handleMarkScheduleDone = async (sch: HealthSchedule) => {
    const base = new Date(`${todayStr}T00:00:00Z`);
    base.setUTCDate(base.getUTCDate() + sch.intervalDays);
    try {
      await saveEntityWithOutbox(db.healthSchedules, 'health_schedule', 'update', {
        ...sch,
        lastAppliedDate: todayStr,
        nextDueDate: base.toISOString().split('T')[0],
        updatedAt: Date.now(),
        version: (sch.version || 1) + 1,
      });
      showToast(`Jornada "${sch.name}" marcada como aplicada.`);
      onRefresh();
    } catch (err) {
      showToast(formatSaveError(err, 'No se pudo actualizar la jornada sanitaria.'), 'error');
    }
  };

  const handlePutInQuarantine = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuarError(null);
    const animal = animalMap.get(quarAnimalId);
    if (!animal) {
      setQuarError('Selecciona un animal activo para enviar a cuarentena.');
      return;
    }
    try {
      const updatedAnimal: Animal = {
        ...animal,
        status: 'quarantined',
        updatedAt: Date.now(),
        version: (animal.version || 1) + 1,
      };
      await saveEntityWithOutbox(db.animals, 'animal', 'update', updatedAnimal);
      await saveEntityWithOutbox(db.healthRecords, 'health', 'create', {
        id: generateId('hlt'),
        farmId: animal.farmId || (currentFarmId !== 'all' ? currentFarmId : 'farm-1'),
        animalId: animal.id,
        date: todayStr,
        type: 'quarantine',
        treatmentName: 'Ingreso a Cuarentena',
        diagnosis: quarReason.trim() || 'Aislamiento preventivo',
        episodeStatus: 'open',
        withdrawalDaysMilk: 0,
        withdrawalDaysMeat: 0,
        createdAt: Date.now(),
      });
      onRefresh();
    } catch (err) {
      console.error('[QUARANTINE SAVE ERROR]', err);
      setQuarError(formatSaveError(err, 'No se pudo enviar el animal a cuarentena.'));
    }
  };

  const handleReleaseQuarantine = async (animal: Animal) => {
    const updatedAnimal: Animal = {
      ...animal,
      status: 'active',
      updatedAt: Date.now(),
      version: (animal.version || 1) + 1,
    };
    await saveEntityWithOutbox(db.animals, 'animal', 'update', updatedAnimal);
    onRefresh();
  };

  const filteredRecords = useMemo(() => {
    return healthRecords.filter(r => {
      if (filterType === 'all') return true;
      return r.type === filterType;
    });
  }, [healthRecords, filterType]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[30px] font-bold text-[#173B33] tracking-tight leading-tight">
            Sanidad y mastitis
          </h1>
          <p className="text-[13px] sm:text-sm text-[#6B7A74] mt-1 font-medium">
            {healthRecords.length} registros clínicos · Control de biológicos, antibióticos y tiempos de retiro
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={async () => {
              const { ExcelService } = await import('../../services/excelService');
              await ExcelService.exportHealthRecordsToExcel(filteredRecords, animalMap);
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
                title: 'Sanidad, Mastitis y Tiempos de Retiro',
                farmName: 'Historial Sanitario',
                columns: ['Fecha', 'Chapeta', 'Tipo', 'Producto', 'Dosis', 'Cuartos', 'Retiro Leche', 'Retiro Carne'],
                rows: filteredRecords.map(h => {
                  const a = animalMap.get(h.animalId);
                  const qList = [
                    h.affectedQuarters?.leftFront && 'AI',
                    h.affectedQuarters?.rightFront && 'AD',
                    h.affectedQuarters?.leftRear && 'PI',
                    h.affectedQuarters?.rightRear && 'PD',
                  ].filter(Boolean);
                  const doseText = h.doseAmount
                    ? `${h.doseAmount} ${h.doseUnit || 'ml'}`
                    : h.doseMl
                    ? `${h.doseMl} ml`
                    : '—';
                  return [
                    h.date,
                    a?.earTagCode || h.animalId,
                    h.type,
                    h.treatmentName,
                    doseText,
                    qList.join(', ') || '—',
                    h.safeMilkDate || 'Libre',
                    h.safeMeatDate || 'Libre',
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
            className="inline-flex items-center justify-center h-10 px-4 text-[13px] font-semibold rounded-[12px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] shadow-2xs transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 mr-1.5" strokeWidth={2} />
            Registrar tratamiento
          </button>
        </div>
      </div>

      {/* Warning Banners for Active Withdrawals */}
      {(activeMilkWithdrawals.length > 0 || activeMeatWithdrawals.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeMilkWithdrawals.length > 0 && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start space-x-3">
              <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-rose-900">
                  {activeMilkWithdrawals.length} Animales con Leche en Retiro
                </h4>
                <p className="text-xs text-rose-700 mt-0.5">
                  No enviar al tanque de leche comunal. Contiene residuos de medicamentos.
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {activeMilkWithdrawals.map(w => {
                    const cow = animalMap.get(w.animalId);
                    return (
                      <span key={w.id} className="text-xs bg-rose-200 text-rose-800 font-bold px-2 py-0.5 rounded">
                        {cow?.earTagCode || w.animalId}:{' '}
                        {w.withdrawalUnknown ? 'Retiro desconocido (Bloqueada)' : `libre el ${w.safeMilkDate}`}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeMeatWithdrawals.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start space-x-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-amber-900">
                  {activeMeatWithdrawals.length} Animales con Restricción de Faena
                </h4>
                <p className="text-xs text-amber-700 mt-0.5">
                  Prohibido su despacho a frigorífico hasta cumplir el tiempo reglamentario de retiro en carne.
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {activeMeatWithdrawals.map(w => {
                    const cow = animalMap.get(w.animalId);
                    return (
                      <span key={w.id} className="text-xs bg-amber-200 text-amber-800 font-bold px-2 py-0.5 rounded">
                        {cow?.earTagCode || w.animalId}:{' '}
                        {w.withdrawalUnknown ? 'Retiro desconocido (Bloqueada)' : `apto el ${w.safeMeatDate}`}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase tracking-wide">
            <span>Tratamientos Totales</span>
            <Syringe className="w-4 h-4 text-ranch-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-gray-900 tabular-nums">{healthRecords.length}</div>
          <div className="text-xs text-gray-500 mt-1">Registros clínicos en la base local</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase tracking-wide">
            <span>Animales en Retiro Leche</span>
            <ShieldAlert className={`w-4 h-4 ${activeMilkWithdrawals.length > 0 ? 'text-rose-600' : 'text-emerald-600'}`} />
          </div>
          <div className={`mt-2 text-2xl font-bold tabular-nums ${activeMilkWithdrawals.length > 0 ? 'text-rose-600' : 'text-gray-900'}`}>
            {activeMilkWithdrawals.length}
          </div>
          <div className="text-xs text-gray-500 mt-1">Control estricto antibióticos</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase tracking-wide">
            <span>Animales en Retiro Carne</span>
            <AlertTriangle className={`w-4 h-4 ${activeMeatWithdrawals.length > 0 ? 'text-amber-600' : 'text-emerald-600'}`} />
          </div>
          <div className={`mt-2 text-2xl font-bold tabular-nums ${activeMeatWithdrawals.length > 0 ? 'text-amber-600' : 'text-gray-900'}`}>
            {activeMeatWithdrawals.length}
          </div>
          <div className="text-xs text-gray-500 mt-1">Tiempo de espera para beneficio</div>
        </div>
      </div>

      {/* Primary Phase 3 Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'records' as const, label: 'Historia Clínica y Retiros', icon: HeartPulse },
          { id: 'schedules' as const, label: `Calendario Sanitario (${healthSchedules.length})`, icon: CalendarCheck },
          { id: 'quarantine' as const, label: `Cuarentena (${quarantinedAnimals.length})`, icon: ShieldBan },
        ].map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-[11px] border transition-colors ${
                subTab === t.id
                  ? 'bg-[#0F3D36] text-[#FFFDF9] border-[#0F3D36]'
                  : 'bg-[#FFFDF9] text-[#173B33] border-[#E8E0D0] hover:bg-[#FAF6EF]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {subTab === 'schedules' && (
        <div className="space-y-4 text-xs">
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#173B33]">
                Protocolos Cundiboyacenses (1 clic)
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    name: 'Ciclo Aftosa + Brucelosis ICA',
                    type: 'vaccine' as const,
                    targetCategory: 'Todo el hato',
                    intervalDays: 180,
                    productSuggestion: 'Aftogan + Cepa 19',
                  },
                  {
                    name: 'Clostridiales / Carbón Sintomático',
                    type: 'vaccine' as const,
                    targetCategory: 'Cría y Levante',
                    intervalDays: 180,
                    productSuggestion: 'Polivalente 8 vías',
                  },
                  {
                    name: 'Desparasitación Levante',
                    type: 'antiparasitic' as const,
                    targetCategory: 'Levante y Ceba',
                    intervalDays: 90,
                    productSuggestion: 'Ivermectina / Albendazol',
                  },
                ].map(p => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => handleApplyPresetSchedule(p)}
                    className="px-2.5 py-1.5 rounded-[9px] bg-[#EEF4E3] text-[#2F5D3A] font-bold hover:bg-[#DDEBC8]"
                  >
                    + {p.name}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleCreateSchedule} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 pt-2 border-t border-[#E8E0D0]">
              <input
                type="text"
                value={schName}
                onChange={e => setSchName(e.target.value)}
                placeholder="Nombre jornada (ej. Aftosa Ciclo II)"
                className="sm:col-span-2 px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                required
              />
              <select
                value={schType}
                onChange={e => setSchType(e.target.value as HealthSchedule['type'])}
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              >
                <option value="vaccine">Vacuna</option>
                <option value="antiparasitic">Desparasitación</option>
                <option value="checkup">Chequeo / CMT</option>
              </select>
              <input
                type="text"
                value={schCategory}
                onChange={e => setSchCategory(e.target.value)}
                placeholder="Categoría (ej. Terneras)"
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              />
              <input
                type="date"
                value={schNextDate}
                onChange={e => setSchNextDate(e.target.value)}
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
              />
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min="1"
                  value={schIntervalDays}
                  onChange={e => setSchIntervalDays(e.target.value)}
                  title="Frecuencia en días"
                  className="w-16 px-2 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                />
                <button
                  type="submit"
                  className="flex-1 px-3 py-2 rounded-[10px] bg-[#C8602F] text-[#FFFDF9] font-bold"
                >
                  Programar
                </button>
              </div>
            </form>
          </div>

          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-2">
            {healthSchedules.length === 0 ? (
              <p className="text-[#6B7A74] italic text-center py-6">
                No hay jornadas sanitarias programadas aún. Usa un protocolo rápido arriba.
              </p>
            ) : (
              healthSchedules.map(sch => (
                <div
                  key={sch.id}
                  className="p-3 rounded-[12px] bg-[#FAF6EF] border border-[#E8E0D0] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-bold text-[#173B33]">{sch.name}</span>
                    <span className="text-[11px] text-[#6B7A74] block">
                      {sch.targetCategory} · Cada {sch.intervalDays} días · Próxima: <strong>{sch.nextDueDate}</strong>
                      {sch.lastAppliedDate ? ` · Última: ${sch.lastAppliedDate}` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleMarkScheduleDone(sch)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[9px] bg-[#0F3D36] text-[#FFFDF9] font-bold self-start sm:self-auto"
                  >
                    <Check className="w-3.5 h-3.5" /> Marcar aplicada (+{sch.intervalDays}d)
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'quarantine' && (
        <div className="space-y-4 text-xs">
          {quarError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800 font-semibold">
              {quarError}
            </div>
          )}
          <form onSubmit={handlePutInQuarantine} className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <AnimalSelect
              animals={animals.filter(a => a.status === 'active')}
              value={quarAnimalId}
              onChange={setQuarAnimalId}
              placeholder="Buscar chapeta o nombre..."
              emptyMessage="Sin animales activos"
              compact
            />
            <input
              type="text"
              value={quarReason}
              onChange={e => setQuarReason(e.target.value)}
              placeholder="Motivo de aislamiento o cuarentena..."
              className="sm:col-span-2 px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-[10px] bg-[#C8602F] text-[#FFFDF9] font-bold"
            >
              Ingresar a Cuarentena
            </button>
          </form>

          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[18px] p-4 space-y-2">
            <h3 className="font-bold text-[#173B33]">Animales actualmente en cuarentena ({quarantinedAnimals.length})</h3>
            {quarantinedAnimals.length === 0 ? (
              <p className="text-[#6B7A74] italic py-4">No hay animales aislados en cuarentena.</p>
            ) : (
              quarantinedAnimals.map(a => (
                <div key={a.id} className="p-3 rounded-[12px] bg-[#FBE4DF]/50 border border-[#F2C0B6] flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-[#9B3321]">{a.earTagCode}</span>{' '}
                    <span className="font-semibold text-[#173B33]">{a.name || ''}</span>
                    <span className="text-[11px] text-[#6B7A74] block">Estado sanitario: En observación / aislamiento</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleReleaseQuarantine(a)}
                    className="px-3 py-1.5 rounded-[9px] bg-[#0F3D36] text-[#FFFDF9] font-bold"
                  >
                    Dar de alta (Activo)
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'records' && (
      <>
      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-gray-200 pb-2">
        {[
          { id: 'all', label: 'Todos los Registros' },
          { id: 'vaccine', label: 'Vacunas y Biológicos' },
          { id: 'treatment', label: 'Tratamientos Clínicos' },
          { id: 'antiparasitic', label: 'Desparasitaciones' },
          { id: 'mastitis', label: 'Mastitis / Ubre' },
          { id: 'lactotropin', label: 'Lactotropina' },
          { id: 'hoof_care', label: 'Podales' },
          { id: 'lab_exam', label: 'Laboratorio' },
          { id: 'surgery', label: 'Cirugías' },
          { id: 'welfare', label: 'Bienestar' }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setFilterType(tab.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              filterType === tab.id
                ? 'bg-ranch-600 text-white'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Health Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full divide-y divide-gray-200 text-left text-xs">
            <thead className="bg-gray-50 text-gray-500 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="pl-4 pr-2 py-3">Fecha</th>
                <th className="px-2 py-3">Animal</th>
                <th className="px-2 py-3">Tipo</th>
                <th className="px-2 py-3">Medicamento / Lote</th>
                <th className="px-2 py-3">Dosis & Vía</th>
                <th className="px-2 py-3">Períodos de Retiro</th>
                <th className="pl-2 pr-4 py-3">Veterinario</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                    No hay registros de sanidad cargados con este filtro.
                  </td>
                </tr>
              ) : (
                filteredRecords.map(r => {
                  const animal = animalMap.get(r.animalId);
                  const isMilkRestricted = r.safeMilkDate && r.safeMilkDate >= todayStr;
                  const isMeatRestricted = r.safeMeatDate && r.safeMeatDate >= todayStr;
                  const typeLabel: Record<string, string> = {
                    vaccine: 'Vacuna',
                    treatment: 'Tratamiento',
                    antiparasitic: 'Desparasitante',
                    mastitis: 'Mastitis',
                    castration: 'Castración',
                    checkup: 'Chequeo',
                    lactotropin: 'Lactotropina (bST)',
                    surgery: 'Cirugía',
                    lab_exam: 'Laboratorio',
                    hoof_care: 'Podal / Cojera',
                    metabolic: 'Metabólica',
                    quarantine: 'Cuarentena',
                    welfare: 'Bienestar',
                  };
                  const routeLabel: Record<string, string> = {
                    subcutaneous: 'Subcutánea',
                    intramuscular: 'Intramuscular',
                    intravenous: 'Intravenosa',
                    topical: 'Tópica',
                    intramammary: 'Intramamaria',
                    oral: 'Oral',
                    'pour-on': 'Pour-on'
                  };

                  return (
                    <tr key={r.id} className="hover:bg-gray-50 transition-colors">
                      <td className="pl-4 pr-2 py-3 font-medium text-gray-700 whitespace-nowrap tabular-nums">{r.date}</td>
                      <td className="px-2 py-3 whitespace-nowrap">
                        <div className="font-bold text-gray-900 font-mono">{animal?.earTagCode || r.animalId}</div>
                        {animal?.name && <div className="text-[11px] text-gray-500">{animal.name}</div>}
                      </td>
                      <td className="px-2 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-gray-100 text-gray-700 border border-gray-200">
                          {typeLabel[r.type] || r.type}
                        </span>
                        {r.mastitisType && (
                          <span className="block text-[10px] text-rose-700 font-semibold mt-0.5 capitalize">
                            {r.mastitisType}
                          </span>
                        )}
                        {r.affectedQuarters && (
                          <span className="block text-[10px] text-[#6B7A74] font-mono mt-0.5">
                            {[
                              r.affectedQuarters.leftFront && 'AI',
                              r.affectedQuarters.rightFront && 'AD',
                              r.affectedQuarters.leftRear && 'PI',
                              r.affectedQuarters.rightRear && 'PD',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-3 font-semibold text-gray-900">
                        <div>{r.treatmentName}</div>
                        {r.batchNumber && <div className="text-[11px] font-mono font-normal text-gray-500">Lote: {r.batchNumber}</div>}
                        {r.diagnosis && <p className="text-[11px] text-gray-500 font-normal">Diag: {r.diagnosis}</p>}
                      </td>
                      <td className="px-2 py-3 text-gray-700 whitespace-nowrap">
                        <span className="font-semibold text-gray-900 tabular-nums">
                          {r.doseAmount || r.doseMl || 'N/A'} {r.doseUnit || (r.doseMl ? 'mL' : '')}
                        </span>
                        {r.administrationRoute && (
                          <span className="block text-[11px] text-gray-500">
                            Vía: {routeLabel[r.administrationRoute] || r.administrationRoute}
                          </span>
                        )}
                        {r.gpsCoordinates && (
                          <a
                            href={GpsService.getGoogleMapsUrl(r.gpsCoordinates.latitude, r.gpsCoordinates.longitude)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center text-[10px] text-blue-600 hover:underline mt-0.5"
                            title="Ver ubicación en Google Maps"
                          >
                            <MapPin className="w-3 h-3 mr-0.5 text-blue-500" />
                            GPS: {r.gpsCoordinates.latitude.toFixed(3)}, {r.gpsCoordinates.longitude.toFixed(3)}
                          </a>
                        )}
                      </td>
                      <td className="px-2 py-3 whitespace-nowrap">
                        {r.withdrawalUnknown ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-800">
                            Retiro desconocido (Bloqueada)
                          </span>
                        ) : (
                        <div className="space-y-1">
                          <div>
                            <span className="text-gray-400 mr-1">Leche:</span>
                            {r.withdrawalDaysMilk > 0 ? (
                              isMilkRestricted ? (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-800">
                                  Hasta {r.safeMilkDate}
                                </span>
                              ) : (
                                <span className="text-emerald-700 font-semibold">Cumplido ({r.withdrawalDaysMilk}d)</span>
                              )
                            ) : (
                              <span className="text-gray-600 font-medium">Sin retiro</span>
                            )}
                          </div>
                          <div>
                            <span className="text-gray-400 mr-1">Carne:</span>
                            {r.withdrawalDaysMeat > 0 ? (
                              isMeatRestricted ? (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-800">
                                  Hasta {r.safeMeatDate}
                                </span>
                              ) : (
                                <span className="text-emerald-700 font-semibold">Apto ({r.withdrawalDaysMeat}d)</span>
                              )
                            ) : (
                              <span className="text-gray-600 font-medium">Sin retiro</span>
                            )}
                          </div>
                        </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        <div>{r.veterinarianName || '-'}</div>
                        <div className="mt-1 flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              r.episodeStatus === 'closed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {r.episodeStatus === 'closed' ? `Cerrado (${r.closedDate || ''})` : 'Abierto'}
                          </span>
                          {r.episodeStatus !== 'closed' && (
                            <button
                              type="button"
                              onClick={() => handleCloseEpisode(r)}
                              className="text-[10px] font-bold text-[#0F3D36] underline"
                            >
                              Cerrar
                            </button>
                          )}
                          {confirmVoidId === r.id ? (
                            <span className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                disabled={voidingId === r.id}
                                onClick={async () => {
                                  setVoidingId(r.id);
                                  try {
                                    await softDeleteEntityWithOutbox(db.healthRecords, 'health', r);
                                    setConfirmVoidId(null);
                                    showToast('Registro sanitario anulado.');
                                    onRefresh();
                                  } catch (err) {
                                    showToast(formatSaveError(err, 'No se pudo anular el registro sanitario.'), 'error');
                                  } finally {
                                    setVoidingId(null);
                                  }
                                }}
                                className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold hover:bg-rose-700 disabled:opacity-50"
                              >
                                Sí
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmVoidId(null)}
                                className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 text-[10px] font-semibold"
                              >
                                No
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmVoidId(r.id)}
                              aria-label="Anular registro sanitario"
                              title="Anular registro"
                              className="ml-auto p-1 rounded text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* Add Treatment Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold text-gray-900 flex items-center space-x-2">
                <Syringe className="w-5 h-5 text-ranch-600" />
                <span>Registrar Tratamiento / Sanidad</span>
              </h3>
              <button onClick={() => setShowAddModal(false)} aria-label="Cerrar" className="p-1 rounded-lg text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-[11px] text-rose-800 font-semibold">
                  {formError}
                </div>
              )}
              {animals.length === 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-900">
                  Aún no tienes animales registrados en esta finca. Registra primero un animal en el módulo de <strong>Animales</strong>.
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <AnimalSelect
                  label="Animal"
                  animals={animals}
                  value={selectedAnimalId}
                  onChange={setSelectedAnimalId}
                  placeholder="Buscar chapeta, nombre o RFID..."
                  renderMeta={a => a.currentStage}
                />
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Fecha de Aplicación</label>
                  <input
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Tipo de Evento</label>
                  <select
                    value={type}
                    onChange={e => setType(e.target.value as any)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  >
                    <option value="vaccine">Vacunación / Biológico</option>
                    <option value="treatment">Tratamiento Clínico / Antibiótico</option>
                    <option value="antiparasitic">Desparasitante / Purgante</option>
                    <option value="mastitis">Sanidad de Ubre / Mastitis</option>
                    <option value="lactotropin">Uso de Lactotropina (bST)</option>
                    <option value="hoof_care">Enfermedad Podal / Pezuñas</option>
                    <option value="metabolic">Trastorno Metabólico</option>
                    <option value="surgery">Procedimiento Quirúrgico</option>
                    <option value="lab_exam">Examen de Laboratorio</option>
                    <option value="welfare">Evaluación de Bienestar</option>
                    <option value="quarantine">Cuarentena / Aislamiento</option>
                    <option value="castration">Castración</option>
                    <option value="checkup">Chequeo General</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Vía de Administración</label>
                  <select
                    value={route}
                    onChange={e => setRoute(e.target.value as any)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  >
                    <option value="subcutaneous">Subcutánea (SC)</option>
                    <option value="intramuscular">Intramuscular (IM)</option>
                    <option value="intravenous">Intravenosa (IV)</option>
                    <option value="topical">Tópica / Pour-On</option>
                    <option value="intramammary">Intramamaria (Pezones)</option>
                    <option value="oral">Oral</option>
                  </select>
                </div>
              </div>

              {type === 'mastitis' && (
                <div className="p-3 bg-rose-50/70 rounded-xl border border-rose-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-rose-900">Sanidad de Ubre · Cuartos Afectados</span>
                    <select
                      value={mastitisType}
                      onChange={e => setMastitisType(e.target.value as 'clinica' | 'subclinica')}
                      className="px-2 py-1 bg-white border border-rose-200 rounded-lg text-[11px] font-semibold"
                    >
                      <option value="clinica">Mastitis clínica</option>
                      <option value="subclinica">Mastitis subclínica (CMT)</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { key: 'leftFront' as const, label: 'AI (Ant. Izq)' },
                      { key: 'rightFront' as const, label: 'AD (Ant. Der)' },
                      { key: 'leftRear' as const, label: 'PI (Post. Izq)' },
                      { key: 'rightRear' as const, label: 'PD (Post. Der)' },
                    ].map((q) => (
                      <button
                        key={q.key}
                        type="button"
                        onClick={() =>
                          setAffectedQuarters(prev => ({ ...prev, [q.key]: !prev[q.key] }))
                        }
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                          affectedQuarters[q.key]
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-gray-700 border-rose-200'
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {type === 'lactotropin' && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900">
                  Registro documental de uso de somatotropina/lactotropina (producto, fecha, responsable y restricciones aplicables). No prescribe dosis automática.
                </div>
              )}

              {type === 'lab_exam' && (
                <div className="grid grid-cols-2 gap-2.5 p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl">
                  <input
                    type="text"
                    value={labSampleType}
                    onChange={e => setLabSampleType(e.target.value)}
                    placeholder="Muestra (sangre, leche, heces...)"
                    className="px-2.5 py-1.5 bg-white border border-indigo-200 rounded-lg text-xs"
                  />
                  <input
                    type="text"
                    value={labResultSummary}
                    onChange={e => setLabResultSummary(e.target.value)}
                    placeholder="Resultado / Hallazgo"
                    className="px-2.5 py-1.5 bg-white border border-indigo-200 rounded-lg text-xs"
                  />
                </div>
              )}

              {type === 'welfare' && (
                <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between">
                  <span className="font-bold text-emerald-900">Puntaje de Bienestar Animal (1-5)</span>
                  <input
                    type="number"
                    min="1"
                    max="5"
                    value={welfareScore}
                    onChange={e => setWelfareScore(e.target.value)}
                    className="w-20 px-2.5 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs font-bold"
                  />
                </div>
              )}

              {medicalInventoryItems.length > 0 && (
                <div className="p-3 bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="block font-semibold text-[#173B33] mb-0.5 flex items-center gap-1">
                      <Package className="w-3.5 h-3.5 text-[#2F5D3A]" /> Descontar de Almacén (opcional)
                    </label>
                    <select
                      value={selectedInventoryId}
                      onChange={e => {
                        setSelectedInventoryId(e.target.value);
                        const found = medicalInventoryItems.find(i => i.id === e.target.value);
                        if (found) {
                          setTreatmentName(found.name);
                          if (found.batchNumber) setBatchNumber(found.batchNumber);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#E8E0D0] rounded-lg text-xs"
                    >
                      <option value="">No descontar de almacén</option>
                      {medicalInventoryItems.map(i => (
                        <option key={i.id} value={i.id}>
                          {i.name} (Disp: {i.stock} {i.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#173B33] mb-0.5">Cant. salida</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={inventoryDeductQty}
                      onChange={e => setInventoryDeductQty(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#E8E0D0] rounded-lg text-xs tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Nombre del Medicamento / Tratamiento</label>
                <input
                  type="text"
                  value={treatmentName}
                  onChange={e => setTreatmentName(e.target.value)}
                  placeholder="Ej: Ceftiofur, Oxitetraciclina L.A., Aftogan..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-0.5">Signos clínicos</label>
                  <input
                    type="text"
                    value={clinicalSigns}
                    onChange={e => setClinicalSigns(e.target.value)}
                    placeholder="Ej: Fiebre, tos..."
                    className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-0.5">Frecuencia (horas)</label>
                  <input
                    type="number"
                    min="1"
                    value={frequencyHours}
                    onChange={e => setFrequencyHours(e.target.value)}
                    placeholder="Ej: 24"
                    className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-0.5">Duración (días)</label>
                  <input
                    type="number"
                    min="1"
                    value={durationDays}
                    onChange={e => setDurationDays(e.target.value)}
                    placeholder="Ej: 3"
                    className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs tabular-nums"
                  />
                </div>
              </div>

              {/* Dosis Exacta y Unidad (Mejora solicitada de Control Ganadero) */}
              <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-200 space-y-3">
                <div className="text-xs font-bold text-blue-900 flex items-center justify-between">
                  <span>Dosis Aplicada y Lote Farmacológico</span>
                  <span className="text-[10px] text-blue-700 font-normal">Dosis exacta por peso/ficha</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-gray-700 mb-0.5">Cantidad</label>
                    <input
                      type="number"
                      step="0.01"
                      value={doseAmount}
                      onChange={e => setDoseAmount(e.target.value)}
                      placeholder="Ej: 5.0"
                      className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-bold text-gray-900"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 mb-0.5">Unidad</label>
                    <select
                      value={doseUnit}
                      onChange={e => setDoseUnit(e.target.value as DoseUnit)}
                      className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-semibold"
                    >
                      <option value="ml">mL / cc</option>
                      <option value="mg">mg</option>
                      <option value="g">gramos</option>
                      <option value="dosis">Dosis / Frasco</option>
                      <option value="tableta">Tableta</option>
                      <option value="spray">Spray / Aplic.</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 mb-0.5">Lote / Registro</label>
                    <input
                      type="text"
                      value={batchNumber}
                      onChange={e => setBatchNumber(e.target.value)}
                      placeholder="LOT-2026-X"
                      className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 mb-0.5">Fecha Vencimiento Medicamento</label>
                    <input
                      type="date"
                      value={expirationDate}
                      onChange={e => setExpirationDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 mb-0.5">Costo Tratamiento ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={cost}
                      onChange={e => setCost(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-semibold"
                    />
                  </div>
                </div>
              </div>

              {/* Geolocalización GPS del Tratamiento */}
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 text-xs font-bold text-gray-800">
                    <MapPin className="w-4 h-4 text-emerald-600" />
                    <span>Ubicación GPS de Aplicación (Potrero / Manga)</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCaptureGps}
                    disabled={gpsLoading}
                    className="inline-flex items-center px-2.5 py-1 text-xs font-bold rounded-lg bg-emerald-100 text-emerald-800 hover:bg-emerald-200 transition-colors"
                  >
                    {gpsLoading ? (
                      <>
                        <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                        Obteniendo GPS...
                      </>
                    ) : (
                      <>
                        <MapPin className="w-3 h-3 mr-1 text-emerald-600" />
                        Capturar GPS Actual
                      </>
                    )}
                  </button>
                </div>

                {gpsLocation && (
                  <div className="mt-2 text-xs text-emerald-700 bg-emerald-50 p-2 rounded-lg border border-emerald-200 flex items-center justify-between">
                    <span>
                      Lat: {gpsLocation.latitude.toFixed(5)}, Lon: {gpsLocation.longitude.toFixed(5)} (±{gpsLocation.accuracy}m)
                    </span>
                    <a
                      href={GpsService.getGoogleMapsUrl(gpsLocation.latitude, gpsLocation.longitude)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline font-semibold flex items-center ml-2"
                    >
                      Ver mapa <ExternalLink className="w-3 h-3 ml-0.5" />
                    </a>
                  </div>
                )}

                {gpsError && (
                  <div className="mt-1 text-[11px] text-rose-600">
                    {gpsError} (puedes continuar sin GPS si estás fuera de cobertura satelital).
                  </div>
                )}
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="font-bold text-amber-900 flex items-center space-x-1.5">
                    <ShieldAlert className="w-4 h-4 text-amber-600" />
                    <span>Tiempos de Retiro (desde última dosis)</span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={withdrawalUnknown}
                      onChange={e => setWithdrawalUnknown(e.target.checked)}
                    />
                    <span>Retiro desconocido (bloquear leche/carne)</span>
                  </label>
                </div>
                {!withdrawalUnknown && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-amber-900 mb-0.5">Retiro en Leche (Días)</label>
                    <input
                      type="number"
                      value={withdrawalMilk}
                      onChange={e => setWithdrawalMilk(e.target.value)}
                      min="0"
                      className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-amber-900 mb-0.5">Retiro en Carne (Días)</label>
                    <input
                      type="number"
                      value={withdrawalMeat}
                      onChange={e => setWithdrawalMeat(e.target.value)}
                      min="0"
                      className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs"
                    />
                  </div>
                </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Veterinario / Aplicador</label>
                  <input
                    type="text"
                    value={vetName}
                    onChange={e => setVetName(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Diagnóstico / Motivo</label>
                  <input
                    type="text"
                    value={diagnosis}
                    onChange={e => setDiagnosis(e.target.value)}
                    placeholder="Ej: Prevención estacional, cojera..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-xl text-gray-700 hover:bg-gray-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving || animals.length === 0}
                  className="px-4 py-2 bg-ranch-600 text-white rounded-xl font-semibold hover:bg-ranch-700 shadow-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Guardar Tratamiento</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
