import React, { useState, useMemo, useEffect } from 'react';
import {
  GitBranch,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Clock,
  Baby,
  BellRing,
  HelpCircle,
  PauseCircle,
  ShieldCheck,
  Syringe,
  Sparkles,
  ArrowRight,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { MaternalOutcome, PregnancyResult, ReproductionEvent, ServiceProtocol } from '../../types/reproduction';
import type { Animal } from '../../types/animal';
import type { InventoryItem } from '../../types/operations';
import { ReproductionEngine } from '../../services/reproductionEngine';
import { calculateInbreedingEstimate } from '../../services/calculatorsEngine';
import { applyInventoryMovement } from '../../services/inventoryService';
import { db } from '../../db';
import { saveEntityWithOutbox, softDeleteEntityWithOutbox } from '../../db/mutations';
import { resolveAnimalPhoto } from '../../services/samplePhotos';
import { useFarmContext } from '../../context/FarmContext';
import { useToast } from '../../context/ToastContext';
import { generateId } from '../../utils/id';
import { formatSaveError } from '../../utils/saveError';
import { readLastPref, saveLastPref } from '../../utils/formPrefs';

interface ReproductionDashboardProps {
  animals: Animal[];
  reproEvents: ReproductionEvent[];
  inventoryItems?: InventoryItem[];
  onRefresh: () => void;
}

export const ReproductionDashboard: React.FC<ReproductionDashboardProps> = ({
  animals,
  reproEvents,
  inventoryItems = [],
  onRefresh
}) => {
  const { showToast } = useToast();
  const [activeSubTab, setActiveSubTab] = useState<'gestation' | 'dryoff'>('gestation');
  const [showEventModal, setShowEventModal] = useState(false);
  const [showDryOffModal, setShowDryOffModal] = useState(false);
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [voidingId, setVoidingId] = useState<string | null>(null);

  // General event form
  const [selectedAnimalId, setSelectedAnimalId] = useState<string>(animals[0]?.id || '');
  const [eventType, setEventType] = useState<ReproductionEvent['eventType']>('insemination');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [sireCode, setSireCode] = useState('');
  const [serviceProtocol, setServiceProtocol] = useState<ServiceProtocol>('ia_convencional');
  const [strawsUsed, setStrawsUsed] = useState<string>('1');
  const [donorId, setDonorId] = useState('');
  const [embryoOrigin, setEmbryoOrigin] = useState('');
  const [heatTime, setHeatTime] = useState('06:30');
  const [heatSigns, setHeatSigns] = useState('Moco cristalino y aceptación de monta');
  const [pregnancyResult, setPregnancyResult] = useState<PregnancyResult>('pregnant');
  const [gestationDays, setGestationDays] = useState<string>('60');
  const [checkMethod, setCheckMethod] = useState<'Palpación rectal' | 'Ecografía' | 'Prueba sanguínea'>('Palpación rectal');
  const [calvingEase, setCalvingEase] = useState<'easy' | 'assisted' | 'cesarean' | 'dystocic'>('easy');
  const [maternalOutcome, setMaternalOutcome] = useState<MaternalOutcome>('sana');
  const [calvesCount, setCalvesCount] = useState<number>(1);
  const [autoCreateCalves, setAutoCreateCalves] = useState<boolean>(true);
  const [calf1Tag, setCalf1Tag] = useState('');
  const [calf1Gender, setCalf1Gender] = useState<'female' | 'male'>('female');
  const [calf1Weight, setCalf1Weight] = useState('36');
  const [calf2Tag, setCalf2Tag] = useState('');
  const [calf2Gender, setCalf2Gender] = useState<'female' | 'male'>('male');
  const [calf2Weight, setCalf2Weight] = useState('32');
  const [abortionCause, setAbortionCause] = useState('Causa desconocida / en estudio');
  const [calfToWeanId, setCalfToWeanId] = useState('');
  const [weaningWeightKg, setWeaningWeightKg] = useState('165');
  const [eventError, setEventError] = useState<string | null>(null);
  const [eventNotes, setEventNotes] = useState('');
  const [technician, setTechnician] = useState(() => readLastPref('vet_name'));
  const [selectedGeneticItemId, setSelectedGeneticItemId] = useState('');
  const [selectedSireAnimalId, setSelectedSireAnimalId] = useState('');

  const geneticInventory = useMemo(
    () => inventoryItems.filter(i => i.category === 'semen_straw' || i.category === 'embryo'),
    [inventoryItems]
  );

  const inbreedingCheck = useMemo(() => {
    if (!selectedSireAnimalId || !selectedAnimalId) return null;
    return calculateInbreedingEstimate(selectedSireAnimalId, selectedAnimalId, animals);
  }, [selectedSireAnimalId, selectedAnimalId, animals]);

  let farmContext: ReturnType<typeof useFarmContext> | null = null;
  try {
    farmContext = useFarmContext();
  } catch {
    // optional fallback
  }
  const activeFarm = farmContext?.currentFarm;
  const farmGestationDefault = activeFarm?.gestationDaysDefault || ReproductionEngine.DEFAULT_BOVINE_GESTATION_DAYS;
  const [gestationDurationOverride, setGestationDurationOverride] = useState<string>(
    String(farmGestationDefault)
  );

  // Specialized Dry-off form
  const [dryOffCowId, setDryOffCowId] = useState<string>(animals[0]?.id || '');
  const [dryOffDate, setDryOffDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [dryOffProduct, setDryOffProduct] = useState('');
  const [dryOffNotes, setDryOffNotes] = useState('');
  const [dryOffError, setDryOffError] = useState<string | null>(null);
  const [isSavingEvent, setIsSavingEvent] = useState(false);
  const [isSavingDryOff, setIsSavingDryOff] = useState(false);

  useEffect(() => {
    if (!selectedAnimalId || !animals.some(a => a.id === selectedAnimalId)) {
      const preferred = animals.find(a => a.gender === 'female') || animals[0];
      setSelectedAnimalId(preferred?.id || '');
    }
  }, [animals, selectedAnimalId]);

  useEffect(() => {
    if (!dryOffCowId || !animals.some(a => a.id === dryOffCowId)) {
      const preferred = animals.find(a => a.gender === 'female') || animals[0];
      setDryOffCowId(preferred?.id || '');
    }
  }, [animals, dryOffCowId]);

  const animalMap = useMemo(() => new Map(animals.map(a => [a.id, a])), [animals]);
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const next45DaysStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 45);
    return d.toISOString().split('T')[0];
  }, []);

  // 1. Pregnant cows list
  const pregnantEvents = useMemo(() => {
    return reproEvents.filter(r => r.pregnancyResult === 'pregnant' && r.projectedCalvingDate);
  }, [reproEvents]);

  // 2. Upcoming calvings in next 45 days
  const upcomingCalvings = useMemo(() => {
    return pregnantEvents.filter(r => 
      r.projectedCalvingDate && r.projectedCalvingDate >= todayStr && r.projectedCalvingDate <= next45DaysStr
    ).sort((a, b) => (a.projectedCalvingDate || '').localeCompare(b.projectedCalvingDate || ''));
  }, [pregnantEvents, todayStr, next45DaysStr]);

  // 3. Dry-Off Alerts (due within 30 days or already due)
  const dryOffAlerts = useMemo(() => {
    return pregnantEvents.filter(r => 
      r.mandatoryDryOffDate && r.mandatoryDryOffDate <= next45DaysStr
    );
  }, [pregnantEvents, next45DaysStr]);

  // 4. Dedicated Dry-Off events recorded
  const dryOffEvents = useMemo(() => {
    return reproEvents.filter(r => r.eventType === 'dry_off');
  }, [reproEvents]);

  // 5. Recurrent Heat Monitor (inseminated 18 to 24 days ago)
  const heatWatchList = useMemo(() => {
    const recentInseminations = reproEvents.filter(r => r.eventType === 'insemination');
    return recentInseminations.map(r => {
      const { inWindow, daysAgo } = ReproductionEngine.isHeatAlertWindow(r.date);
      return { event: r, inWindow, daysAgo, animal: animalMap.get(r.animalId) };
    }).filter(item => item.inWindow);
  }, [reproEvents, animalMap]);

  // 6. Herd Reproductive KPIs (IEP, Days Open, Conception Rate, Straws per Conception)
  const reproKpis = useMemo(
    () => ReproductionEngine.computeReproductionKpis(animals, reproEvents),
    [animals, reproEvents]
  );

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setEventError(null);
    const animal = animalMap.get(selectedAnimalId);
    if (!animal) {
      setEventError('Selecciona una hembra válida antes de guardar el evento reproductivo.');
      return;
    }
    setIsSavingEvent(true);
    try {

    let projectedCalvingDate: string | undefined;
    let mandatoryDryOffDate: string | undefined;

    const parsedOverride = Number.parseInt(gestationDurationOverride, 10);
    const effectiveGestationDays =
      Number.isFinite(parsedOverride) && parsedOverride >= 100 && parsedOverride <= 400
        ? parsedOverride
        : farmGestationDefault;

    if (eventType === 'insemination' || eventType === 'bull_service') {
      const dates = ReproductionEngine.calculateDates(
        eventDate,
        animal.species || 'bovine',
        animal.breedComposition,
        effectiveGestationDays
      );
      projectedCalvingDate = dates.projectedCalvingDate;
      mandatoryDryOffDate = dates.mandatoryDryOffDate;
    } else if (eventType === 'pregnancy_check' && pregnancyResult === 'pregnant') {
      const days = Math.max(0, parseInt(gestationDays, 10) || 0);
      const conception = new Date(eventDate);
      conception.setDate(conception.getDate() - days);
      const dates = ReproductionEngine.calculateDates(
        conception.toISOString().split('T')[0],
        animal.species || 'bovine',
        animal.breedComposition,
        effectiveGestationDays
      );
      projectedCalvingDate = dates.projectedCalvingDate;
      mandatoryDryOffDate = dates.mandatoryDryOffDate;
    }

    const createdCalfIds: string[] = [];
    if (eventType === 'calving' && autoCreateCalves) {
      const specs = [
        { tag: calf1Tag.trim(), gender: calf1Gender, weight: Number(calf1Weight) || undefined },
        ...(calvesCount === 2
          ? [{ tag: calf2Tag.trim(), gender: calf2Gender, weight: Number(calf2Weight) || undefined }]
          : []),
      ];

      for (const spec of specs) {
        if (!spec.tag) {
          setEventError('Ingresa la chapeta de cada cría para darla de alta (o desmarca "Crear ficha de cría").');
          return;
        }
        const dup = await db.animals
          .where('farmId')
          .equals(animal.farmId)
          .and((a) => !a.deletedAt && a.earTagCode.toLowerCase() === spec.tag.toLowerCase())
          .first();
        if (dup) {
          setEventError(`La chapeta ${spec.tag} ya existe en esta finca.`);
          return;
        }
      }

      const nowCalf = Date.now();
      for (const spec of specs) {
        const calfId = generateId('anm');
        createdCalfIds.push(calfId);
        const calf: Animal = {
          id: calfId,
          earTagCode: spec.tag.toUpperCase(),
          species: animal.species || 'bovine',
          gender: spec.gender,
          birthDate: eventDate,
          birthWeightKg: spec.weight,
          currentWeightKg: spec.weight,
          currentStage: 'calf',
          purpose: animal.purpose,
          breedComposition: animal.breedComposition?.length
            ? animal.breedComposition
            : [{ breedId: 'custom', breedName: 'Mestizo', percentage: 100 }],
          farmId: animal.farmId,
          lotId: animal.lotId,
          status: 'active',
          reproductiveStatus: spec.gender === 'female' ? 'preservicio' : 'no_aplica',
          lactationStatus: 'no_aplica',
          originType: 'farm_born',
          motherId: animal.id,
          fatherExternalName: sireCode || undefined,
          conceptionMethod: serviceProtocol === 'te_fiv' ? 'embryo_transfer' : serviceProtocol === 'monta_natural' ? 'natural_service' : 'artificial_insemination',
          photoUrl: resolveAnimalPhoto(undefined, animal.breedComposition),
          createdAt: nowCalf,
          updatedAt: nowCalf,
          version: 1,
        };
        await saveEntityWithOutbox(db.animals, 'animal', 'create', calf);
      }
    }

    const combinedNotes =
      eventType === 'pregnancy_check'
        ? `${checkMethod}${pregnancyResult === 'pregnant' ? ` · ~${gestationDays} días` : pregnancyResult === 'doubtful' ? ' · Por confirmar' : ' · Vacía'}${eventNotes.trim() ? ` · ${eventNotes.trim()}` : ''}`
        : eventType === 'heat'
        ? `Hora: ${heatTime} · Signos: ${heatSigns}${eventNotes.trim() ? ` · ${eventNotes.trim()}` : ''}`
        : eventType === 'abortion'
        ? `Causa: ${abortionCause}${eventNotes.trim() ? ` · ${eventNotes.trim()}` : ''}`
        : eventNotes.trim() || undefined;

    const newEvent: ReproductionEvent = {
      id: generateId('rep'),
      farmId: animal.farmId,
      animalId: selectedAnimalId,
      eventType,
      date: eventDate,
      heatTime: eventType === 'heat' ? heatTime : undefined,
      heatSigns: eventType === 'heat' ? heatSigns : undefined,
      sireId: sireCode || undefined,
      serviceProtocol: eventType === 'insemination' || eventType === 'bull_service' ? serviceProtocol : undefined,
      strawsUsed: eventType === 'insemination' ? Math.max(1, Number.parseInt(strawsUsed, 10) || 1) : undefined,
      donorId: serviceProtocol === 'te_fiv' && donorId.trim() ? donorId.trim() : undefined,
      embryoOrigin: serviceProtocol === 'te_fiv' && embryoOrigin.trim() ? embryoOrigin.trim() : undefined,
      method:
        serviceProtocol === 'te_fiv'
          ? 'embryo_transfer'
          : eventType === 'bull_service' || serviceProtocol === 'monta_natural'
          ? 'natural_service'
          : 'artificial_insemination',
      technicianName: technician || undefined,
      pregnancyResult: eventType === 'pregnancy_check' ? pregnancyResult : undefined,
      daysPregnant: eventType === 'pregnancy_check' && pregnancyResult === 'pregnant' ? Number(gestationDays) || undefined : undefined,
      gestationDaysUsed: effectiveGestationDays,
      projectedCalvingDate,
      mandatoryDryOffDate,
      calvingEase: eventType === 'calving' ? calvingEase : undefined,
      maternalOutcome: eventType === 'calving' ? maternalOutcome : undefined,
      calvesCount: eventType === 'calving' ? calvesCount : undefined,
      createdCalfIds: createdCalfIds.length > 0 ? createdCalfIds : undefined,
      abortionCause: eventType === 'abortion' ? abortionCause : undefined,
      weaningWeightKg: eventType === 'weaning' ? Number(weaningWeightKg) || undefined : undefined,
      notes: combinedNotes,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await saveEntityWithOutbox(db.reproductionEvents, 'reproduction', 'create', newEvent);

    if (
      (eventType === 'insemination' || eventType === 'bull_service') &&
      selectedGeneticItemId
    ) {
      const tankItem = geneticInventory.find(i => i.id === selectedGeneticItemId);
      const qty = Math.max(1, Number.parseInt(strawsUsed, 10) || 1);
      if (tankItem) {
        const res = applyInventoryMovement(tankItem, {
          id: generateId('mov'),
          date: eventDate,
          type: 'out',
          quantity: qty,
          referenceId: newEvent.id,
          notes: `Servicio a ${animal.earTagCode}`,
        });
        if (res.applied) {
          await db.inventoryItems.put(res.item);
        }
      }
    }

    // Update independent cow reproductive/lactation states automatically
    const updatedCow: Animal = { ...animal, updatedAt: Date.now(), version: (animal.version || 1) + 1 };
    let shouldUpdateCow = false;
    if (eventType === 'insemination' || eventType === 'bull_service') {
      updatedCow.reproductiveStatus = 'servida_por_confirmar';
      shouldUpdateCow = true;
    } else if (eventType === 'pregnancy_check') {
      updatedCow.reproductiveStatus =
        pregnancyResult === 'pregnant'
          ? 'prenada_confirmada'
          : pregnancyResult === 'doubtful'
          ? 'servida_por_confirmar'
          : 'vacia_abierta';
      shouldUpdateCow = true;
    } else if (eventType === 'calving') {
      updatedCow.reproductiveStatus = 'vacia_abierta';
      updatedCow.lactationStatus = 'lactante_hato';
      updatedCow.currentStage = 'adult';
      shouldUpdateCow = true;
    } else if (eventType === 'abortion') {
      updatedCow.reproductiveStatus = 'vacia_abierta';
      shouldUpdateCow = true;
    } else if (eventType === 'dry_off') {
      updatedCow.lactationStatus = 'seca_horra';
      shouldUpdateCow = true;
    }
    if (shouldUpdateCow) {
      await saveEntityWithOutbox(db.animals, 'animal', 'update', updatedCow);
    }

    // If weaning, advance selected calf to Levante ('weaned') and log weight if entered
    if (eventType === 'weaning' && calfToWeanId) {
      const calfRec = animalMap.get(calfToWeanId);
      if (calfRec) {
        const parsedW = Number(weaningWeightKg);
        await saveEntityWithOutbox(db.animals, 'animal', 'update', {
          ...calfRec,
          currentStage: 'weaned',
          currentWeightKg: parsedW > 0 ? parsedW : calfRec.currentWeightKg,
          updatedAt: Date.now(),
          version: (calfRec.version || 1) + 1,
        });
      }
    }

      if (technician.trim()) {
        saveLastPref('vet_name', technician.trim());
      }
      setEventNotes('');
      setCalf1Tag('');
      setCalf2Tag('');
      setShowEventModal(false);
      showToast('Evento reproductivo guardado.');
      onRefresh();
    } catch (err) {
      console.error('[REPRO EVENT SAVE ERROR]', err);
      setEventError(formatSaveError(err, 'No se pudo guardar el evento reproductivo. Intenta de nuevo.'));
    } finally {
      setIsSavingEvent(false);
    }
  };

  const handleSaveDryOff = async (e: React.FormEvent) => {
    e.preventDefault();
    setDryOffError(null);
    const dryAnimal = animalMap.get(dryOffCowId);
    if (!dryAnimal) {
      setDryOffError('Selecciona una vaca válida para registrar el secado.');
      return;
    }

    setIsSavingDryOff(true);
    try {
      const newEvent: ReproductionEvent = {
        id: generateId('dry'),
        farmId: dryAnimal.farmId || activeFarm?.id || 'farm-1',
        animalId: dryOffCowId,
        eventType: 'dry_off',
        date: dryOffDate,
        dryOffTherapyProduct: dryOffProduct.trim() || undefined,
        dryOffStatus: 'active_drying',
        notes: dryOffNotes.trim() || undefined,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };

      await saveEntityWithOutbox(db.reproductionEvents, 'reproduction', 'create', newEvent);
      await saveEntityWithOutbox(db.animals, 'animal', 'update', {
        ...dryAnimal,
        lactationStatus: 'seca_horra',
        updatedAt: Date.now(),
        version: (dryAnimal.version || 1) + 1,
      });

      setShowDryOffModal(false);
      showToast('Secado registrado correctamente.');
      onRefresh();
    } catch (err) {
      console.error('[DRY OFF SAVE ERROR]', err);
      setDryOffError(formatSaveError(err, 'No se pudo registrar el secado. Intenta de nuevo.'));
    } finally {
      setIsSavingDryOff(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[30px] font-bold text-[#173B33] tracking-tight leading-tight">
            Reproducción
          </h1>
          <p className="text-[13px] sm:text-sm text-[#6B7A74] mt-1 font-medium">
            {pregnantEvents.length} {pregnantEvents.length === 1 ? 'gestación activa' : 'gestaciones activas'} · Secado a 60 días, celos cíclicos y proyecciones por raza
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setEventError(null);
              setEventDate(new Date().toISOString().split('T')[0]);
              setEventType('pregnancy_check');
              setShowEventModal(true);
            }}
            className="inline-flex items-center justify-center h-10 px-4 text-[13px] font-semibold rounded-[12px] bg-[#FFFDF9] hover:bg-[#F1EADB] text-[#173B33] border border-[#E8E0D0] transition-colors shrink-0"
          >
            <CheckCircle2 className="w-4 h-4 mr-1.5 text-[#2F5D3A]" strokeWidth={1.8} />
            Chequeo reproductivo
          </button>

          <button
            type="button"
            onClick={() => {
              setEventError(null);
              setEventDate(new Date().toISOString().split('T')[0]);
              setEventType('insemination');
              setShowEventModal(true);
            }}
            className="inline-flex items-center justify-center h-10 px-4 text-[13px] font-semibold rounded-[12px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] transition-colors shadow-2xs shrink-0"
          >
            <Plus className="w-4 h-4 mr-1.5" strokeWidth={2} />
            Registrar evento
          </button>
        </div>
      </div>

      {/* Sub-navigation Pill Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E8E0D0] pb-3">
        <button
          onClick={() => setActiveSubTab('gestation')}
          className={`px-4 py-2 text-[13px] font-semibold rounded-[11px] transition-colors flex items-center space-x-2 ${
            activeSubTab === 'gestation'
              ? 'bg-[#C5D9A3] text-[#173B33]'
              : 'bg-[#FFFDF9] text-[#6B7A74] border border-[#E8E0D0] hover:text-[#173B33]'
          }`}
        >
          <GitBranch className="w-4 h-4" strokeWidth={1.6} />
          <span>Gestaciones, servicios y partos ({pregnantEvents.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab('dryoff')}
          className={`px-4 py-2 text-[13px] font-semibold rounded-[11px] transition-colors flex items-center space-x-2 ${
            activeSubTab === 'dryoff'
              ? 'bg-[#C5D9A3] text-[#173B33]'
              : 'bg-[#FFFDF9] text-[#6B7A74] border border-[#E8E0D0] hover:text-[#173B33]'
          }`}
        >
          <PauseCircle className="w-4 h-4" strokeWidth={1.6} />
          <span>Módulo de secado y terapia mamaria ({dryOffAlerts.length})</span>
        </button>
      </div>

      {activeSubTab === 'gestation' ? (
        <>
          {/* Reproductive KPIs Strip (TASK-030 to TASK-032) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                label: 'Tasa de Preñez',
                value: reproKpis.pregnancyRatePercent !== null ? `${reproKpis.pregnancyRatePercent}%` : '—',
                sub: `${reproKpis.pregnantCount} / ${reproKpis.eligibleFemalesCount} hembras aptas`,
              },
              {
                label: 'Tasa Concepción',
                value: reproKpis.conceptionRatePercent !== null ? `${reproKpis.conceptionRatePercent}%` : '—',
                sub: `${reproKpis.confirmedPregnanciesCount} / ${reproKpis.servicesCount} servicios`,
              },
              {
                label: 'IEP Promedio',
                value: reproKpis.avgCalvingIntervalDays !== null ? `${reproKpis.avgCalvingIntervalDays} d` : 'N/D',
                sub: 'Intervalo entre partos',
              },
              {
                label: 'Días Abiertos',
                value: reproKpis.avgDaysOpen !== null ? `${reproKpis.avgDaysOpen} d` : 'N/D',
                sub: reproKpis.avgCalvingToFirstServiceDays !== null
                  ? `Parto-1er serv: ${reproKpis.avgCalvingToFirstServiceDays} d`
                  : 'Parto a preñez',
              },
              {
                label: 'Serv. / Concepción',
                value: reproKpis.servicesPerConception !== null ? String(reproKpis.servicesPerConception) : '—',
                sub: `Abortos: ${reproKpis.abortionsCount}`,
              },
              {
                label: 'Pajillas / Preñez',
                value: reproKpis.strawsPerConception !== null ? String(reproKpis.strawsPerConception) : '—',
                sub: `${reproKpis.strawsUsedTotal} pajillas usadas`,
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-[#FFFDF9] p-3.5 rounded-2xl border border-[#E8E0D0] shadow-2xs"
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6B7A74] block">
                  {kpi.label}
                </span>
                <span className="text-xl font-black text-[#173B33] tabular-nums mt-0.5 block">
                  {kpi.value}
                </span>
                <span className="text-[10px] text-[#6B7A74]">{kpi.sub}</span>
              </div>
            ))}
          </div>

          {/* Tri-Dashboard Alert Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        
        {/* Card 1: Secado Obligatorio */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-gray-800 uppercase tracking-wide flex items-center">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 mr-1.5 shrink-0" />
                Alerta de Secado (60d)
              </span>
              <span className="text-[11px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 tabular-nums">
                {dryOffAlerts.length} {dryOffAlerts.length === 1 ? 'vaca' : 'vacas'}
              </span>
            </div>
            <p className="text-xs text-gray-600">
              Vacas que deben dejar de ordeñarse inmediatamente para garantizar descanso mamario y calostro óptimo.
            </p>
          </div>

          <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5">
            {dryOffAlerts.slice(0, 3).map(r => {
              const a = animalMap.get(r.animalId);
              return (
                <div key={r.id} className="flex items-center justify-between text-xs bg-amber-50/70 p-2 rounded-xl">
                  <span className="font-bold text-gray-800">{a?.earTagCode} ({a?.name || 'Vaca'})</span>
                  <span className="font-semibold text-amber-800 tabular-nums">Fecha: {r.mandatoryDryOffDate}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Card 2: Partos Inminentes */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-gray-800 uppercase tracking-wide flex items-center">
                <Baby className="w-3.5 h-3.5 text-blue-600 mr-1.5 shrink-0" />
                Partos Próximos (45d)
              </span>
              <span className="text-[11px] font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 tabular-nums">
                {upcomingCalvings.length} {upcomingCalvings.length === 1 ? 'parto' : 'partos'}
              </span>
            </div>
            <p className="text-xs text-gray-600">
              Trasladar al potrero de maternidad para vigilancia 24h, agua limpia y sales preparto.
            </p>
          </div>

          <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5">
            {upcomingCalvings.slice(0, 3).map(r => {
              const a = animalMap.get(r.animalId);
              return (
                <div key={r.id} className="flex items-center justify-between text-xs bg-blue-50/70 p-2 rounded-xl">
                  <span className="font-bold text-gray-800">{a?.earTagCode} ({a?.name || 'Vaca'})</span>
                  <span className="font-semibold text-blue-800 tabular-nums">{r.projectedCalvingDate}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Card 3: Semáforo de Celos Recurrentes */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-gray-800 uppercase tracking-wide flex items-center">
                <BellRing className="w-3.5 h-3.5 text-rose-600 mr-1.5 shrink-0" />
                Celo Cíclico (18-24d)
              </span>
              <span className="text-[11px] font-bold bg-gray-100 text-gray-700 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 tabular-nums">
                {heatWatchList.length} en ventana
              </span>
            </div>
            <p className="text-xs text-gray-600">
              Monitorear comportamiento matutino/vespertino para detectar celos repetidos o confirmar no-retorno.
            </p>
          </div>

          <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5">
            {heatWatchList.length === 0 ? (
              <p className="text-xs text-gray-400 italic">No hay vacas en ventana de celo hoy.</p>
            ) : (
              heatWatchList.map(item => (
                <div key={item.event.id} className="flex items-center justify-between text-xs bg-rose-50/60 p-2 rounded-xl">
                  <span className="font-bold text-gray-800">{item.animal?.earTagCode}</span>
                  <span className="font-bold text-rose-700">Día {item.daysAgo} post-servicio</span>
                </div>
              ))
            )}
          </div>
        </div>

      </div>

      {/* Detailed Gestation Registry Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
          <h2 className="text-sm font-bold text-gray-900">Registro Integral de Gestaciones y Partos Proyectados</h2>
          <span className="text-xs text-gray-500 font-medium">Fórmula gestación: Bos taurus (283d) • Bos indicus (292d)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50/80 border-b border-gray-200 font-semibold text-gray-500 uppercase">
              <tr>
                <th className="py-3 px-4">Hembra / Chapeta</th>
                <th className="py-3 px-4">Fecha Servicio</th>
                <th className="py-3 px-4">Toro / Pajilla</th>
                <th className="py-3 px-4">Secado Obligatorio</th>
                <th className="py-3 px-4">Parto Estimado</th>
                <th className="py-3 px-4">Diagnóstico</th>
                <th className="py-3 px-4">Inseminador / Vet</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {pregnantEvents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-gray-400 font-medium">
                    No hay gestaciones confirmadas registradas.
                  </td>
                </tr>
              ) : (
                pregnantEvents.map(r => {
                  const a = animalMap.get(r.animalId);
                  return (
                    <tr key={r.id} className="hover:bg-gray-50">
                      <td className="py-3 px-4 font-bold text-gray-900">
                        {a?.earTagCode}
                        <span className="block text-gray-500 font-normal text-[11px]">{a?.name || 'Sin nombre'}</span>
                      </td>
                      <td className="py-3 px-4 font-medium text-gray-700">{r.date}</td>
                      <td className="py-3 px-4 text-gray-600">{r.sireId || 'Toro del hato'}</td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          {r.mandatoryDryOffDate || 'Pendiente'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200">
                          {r.projectedCalvingDate}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                          PREÑADA
                        </span>
                      </td>
                      <td className="py-3 px-4 text-gray-500">{r.technicianName || '—'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
      ) : (
        /* Dedicated Dry-Off Subview */
        <div className="space-y-6 animate-in fade-in">
          {/* Dry Off Header & Actions */}
          <div className="bg-amber-900 text-white rounded-3xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-xl">
              <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-amber-800 text-amber-200 text-xs font-bold">
                <PauseCircle className="w-3.5 h-3.5" />
                <span>Protocolo de Vaca Seca (60 Días de Descanso Mamario)</span>
              </div>
              <h2 className="text-xl font-extrabold tracking-tight">
                Módulo Especial de Secado y Terapia Mamaria
              </h2>
              <p className="text-xs text-amber-200 leading-relaxed">
                El período seco es vital para la regeneración del tejido glandular de la ubre, la síntesis de inmunoglobulinas 
                para el calostro y la prevención de mastitis en la siguiente lactancia.
              </p>
            </div>

            <button
              onClick={() => {
                setDryOffError(null);
                setDryOffDate(new Date().toISOString().split('T')[0]);
                setShowDryOffModal(true);
              }}
              className="inline-flex items-center justify-center px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-amber-950 font-bold text-xs rounded-xl shadow-xs transition-colors shrink-0"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Registrar Secado & Terapia de Ubre
            </button>
          </div>

          {/* Cards Grid: Dry Off Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-amber-200 shadow-2xs">
              <div className="text-xs font-bold text-amber-800 uppercase tracking-wider">Vacas Próximas a Secar</div>
              <div className="text-2xl font-black text-amber-900 mt-1">{dryOffAlerts.length}</div>
              <p className="text-[11px] text-gray-500 mt-0.5">En los próximos 45 días o fecha vencida</p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-2xs">
              <div className="text-xs font-bold text-gray-700 uppercase tracking-wider">En Secado Activo</div>
              <div className="text-2xl font-black text-gray-900 mt-1">{dryOffEvents.length}</div>
              <p className="text-[11px] text-gray-500 mt-0.5">Vacas descansando en potrero de maternidad</p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-2xs">
              <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Con Terapia Mamaria</div>
              <div className="text-2xl font-black text-emerald-900 mt-1">
                {dryOffEvents.filter(d => d.dryOffTherapyProduct).length}
              </div>
              <p className="text-[11px] text-gray-500 mt-0.5">Protegidas con antibiótico o sellador</p>
            </div>
          </div>

          {/* Section 1: Vacas que deben secarse pronto */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
            <div className="p-4 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <h3 className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                  Vacas por Secar Urgente o Próximamente ({dryOffAlerts.length})
                </h3>
              </div>
              <span className="text-[11px] text-amber-800 font-semibold">Suspender ordeño a los 220 días de preñez</span>
            </div>

            <div className="divide-y divide-gray-100">
              {dryOffAlerts.length === 0 ? (
                <div className="p-6 text-center text-xs text-gray-400">
                  No hay vacas pendientes de secado en esta finca en este momento.
                </div>
              ) : (
                dryOffAlerts.map(r => {
                  const cow = animalMap.get(r.animalId);
                  return (
                    <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-gray-50">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-gray-900 text-sm">{cow?.earTagCode}</span>
                          <span className="text-xs text-gray-500 font-medium">({cow?.name || 'Vaca'})</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                            Fecha Límite: {r.mandatoryDryOffDate}
                          </span>
                        </div>
                        <div className="text-xs text-gray-500 mt-1">
                          Parto proyectado: <span className="font-semibold text-gray-700">{r.projectedCalvingDate}</span> • 
                          Pajilla/Toro: <span className="font-semibold text-gray-700">{r.sireId || 'Hato'}</span>
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          setDryOffCowId(r.animalId);
                          setShowDryOffModal(true);
                        }}
                        className="inline-flex items-center px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-2xs self-start sm:self-auto transition-colors"
                      >
                        <Syringe className="w-3.5 h-3.5 mr-1" />
                        Registrar Secado Ahora
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Section 2: Historial de Vacas en Secado */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
            <div className="p-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
              <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center">
                <CheckCircle2 className="w-4 h-4 mr-1.5 text-emerald-600" />
                Vacas en Secado Registradas ({dryOffEvents.length})
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 font-semibold uppercase">
                  <tr>
                    <th className="py-2.5 px-4">Vaca / Chapeta</th>
                    <th className="py-2.5 px-4">Fecha Secado</th>
                    <th className="py-2.5 px-4">Terapia Mamaria Aplicada</th>
                    <th className="py-2.5 px-4">Estado</th>
                    <th className="py-2.5 px-4">Notas</th>
                    <th className="py-2.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {dryOffEvents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-gray-400">
                        No hay eventos de secado formalmente guardados aún.
                      </td>
                    </tr>
                  ) : (
                    dryOffEvents.map(d => {
                      const cow = animalMap.get(d.animalId);
                      return (
                        <tr key={d.id} className="hover:bg-gray-50">
                          <td className="py-3 px-4 font-bold text-gray-900">
                            {cow?.earTagCode || d.animalId}
                            <span className="block text-[11px] text-gray-400 font-normal">{cow?.name}</span>
                          </td>
                          <td className="py-3 px-4 font-medium text-gray-700">{d.date}</td>
                          <td className="py-3 px-4 text-emerald-700 font-semibold flex items-center">
                            <ShieldCheck className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                            {d.dryOffTherapyProduct || 'Secado sin fármaco'}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              En descanso mamario
                            </span>
                          </td>
                          <td className="py-3 px-4 text-gray-500">{d.notes || '—'}</td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmVoidId === d.id ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={voidingId === d.id}
                                  onClick={async () => {
                                    setVoidingId(d.id);
                                    try {
                                      await softDeleteEntityWithOutbox(db.reproductionEvents, 'reproduction', d);
                                      setConfirmVoidId(null);
                                      showToast('Secado anulado correctamente.');
                                      onRefresh();
                                    } catch (err) {
                                      showToast(formatSaveError(err, 'No se pudo anular el evento.'), 'error');
                                    } finally {
                                      setVoidingId(null);
                                    }
                                  }}
                                  className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold"
                                >
                                  Sí
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmVoidId(null)}
                                  className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 text-[10px] font-semibold"
                                >
                                  No
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmVoidId(d.id)}
                                aria-label="Anular secado"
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

        </div>
      )}

      {/* Modal for Specialized Dry-Off Registration */}
      {showDryOffModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col">
            <div className="bg-gradient-to-r from-amber-700 to-amber-900 text-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-amber-200">
                  <PauseCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base">Registrar Secado & Terapia Mamaria</h3>
                  <p className="text-xs text-amber-200">Protocolo profiláctico de suspensión de ordeño</p>
                </div>
              </div>
              <button
                onClick={() => setShowDryOffModal(false)}
                className="p-1 rounded-full text-amber-200 hover:text-white hover:bg-white/10"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveDryOff} className="p-6 space-y-4 text-xs">
              {dryOffError && (
                <div className="p-2.5 bg-[#FBE4DF] border border-[#F2C0B6] rounded-[10px] text-[#9B3321] font-semibold">
                  {dryOffError}
                </div>
              )}
              <div>
                <label className="block font-bold text-gray-700 mb-1">Vaca a Secar</label>
                <select
                  value={dryOffCowId}
                  onChange={e => setDryOffCowId(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-bold text-gray-900 focus:ring-2 focus:ring-amber-500"
                >
                  {animals.filter(a => a.gender === 'female').map(a => (
                    <option key={a.id} value={a.id}>
                      {a.earTagCode} - {a.name || 'Sin nombre'} ({a.currentStage})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">Fecha Efectiva de Secado</label>
                <input
                  type="date"
                  value={dryOffDate}
                  onChange={e => setDryOffDate(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-semibold"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Producto de Terapia de Secado (Antibiótico intramamario / Sellador)
                </label>
                <input
                  type="text"
                  value={dryOffProduct}
                  onChange={e => setDryOffProduct(e.target.value)}
                  placeholder="Ej: Cefa-Dry, Ubrocelan, Teatseal..."
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-medium"
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Infundir un inyector intramamario en cada cuarto tras el último ordeño a fondo.
                </p>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">Notas / Observaciones del Secado</label>
                <textarea
                  rows={2}
                  value={dryOffNotes}
                  onChange={e => setDryOffNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl"
                  placeholder="Potrero de maternidad asignado, desinfección de pezones..."
                />
              </div>

              <div className="pt-3 border-t border-gray-200 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowDryOffModal(false)}
                  className="px-4 py-2 font-semibold text-gray-600 hover:bg-gray-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingDryOff || animals.length === 0}
                  className="px-5 py-2 font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isSavingDryOff && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Confirmar Secado</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal for New Reproduction Event / Chequeo Reproductivo */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FFFDF9] rounded-[20px] max-w-md w-full shadow-xl border border-[#E8E0D0] p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#173B33] flex items-center space-x-2">
              <GitBranch className="w-5 h-5 text-[#2F5D3A]" strokeWidth={1.7} />
              <span>
                {eventType === 'pregnancy_check'
                  ? 'Chequeo reproductivo (Palpación / Eco)'
                  : 'Registrar evento reproductivo'}
              </span>
            </h2>

            <form onSubmit={handleSaveEvent} className="space-y-3 text-xs">
              {eventError && (
                <div className="p-2.5 bg-[#FBE4DF] border border-[#F2C0B6] rounded-[10px] text-[#9B3321] font-semibold">
                  {eventError}
                </div>
              )}
              <div>
                <label className="block font-semibold text-[#173B33] mb-1">Hembra receptora / Madre</label>
                <select
                  value={selectedAnimalId}
                  onChange={e => setSelectedAnimalId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] font-medium text-[#173B33]"
                >
                  {animals.filter(a => a.gender === 'female').map(a => (
                    <option key={a.id} value={a.id}>
                      {a.earTagCode} - {a.name || 'Sin nombre'} ({a.species})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Tipo de evento</label>
                  <select
                    value={eventType}
                    onChange={e => setEventType(e.target.value as any)}
                    className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] font-medium text-[#173B33]"
                  >
                    <option value="pregnancy_check">Chequeo reproductivo</option>
                    <option value="insemination">Inseminación / T.E. / IATF</option>
                    <option value="bull_service">Monta natural (toro)</option>
                    <option value="heat">Celo detectado</option>
                    <option value="calving">Parto y alta de crías</option>
                    <option value="weaning">Destete de cría</option>
                    <option value="abortion">Aborto / pérdida gestacional</option>
                    <option value="dry_off">Secado de vaca</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Fecha</label>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={e => setEventDate(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] font-medium text-[#173B33]"
                  />
                </div>
              </div>

              {eventType === 'pregnancy_check' ? (
                <div className="space-y-3 bg-[#FAF6EF] p-3.5 rounded-[14px] border border-[#E8E0D0]">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Método</label>
                      <select
                        value={checkMethod}
                        onChange={e => setCheckMethod(e.target.value as any)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] font-medium text-[#173B33]"
                      >
                        <option value="Palpación rectal">Palpación rectal</option>
                        <option value="Ecografía">Ecografía</option>
                        <option value="Prueba sanguínea">Prueba sanguínea</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Resultado</label>
                      <select
                        value={pregnancyResult}
                        onChange={e => setPregnancyResult(e.target.value as PregnancyResult)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] font-semibold text-[#173B33]"
                      >
                        <option value="pregnant">Preñada (Confirmada)</option>
                        <option value="doubtful">Dudosa / Por confirmar</option>
                        <option value="open">Vacía (Abierta)</option>
                      </select>
                    </div>
                  </div>

                  {pregnancyResult === 'pregnant' && (
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">
                        Días de gestación estimados (para proyectar parto y secado)
                      </label>
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {['35', '60', '90', '120', '150', '180'].map(d => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setGestationDays(d)}
                            className={`px-2.5 py-1 rounded-[8px] text-[11px] font-semibold transition-colors ${
                              gestationDays === d
                                ? 'bg-[#C5D9A3] text-[#173B33]'
                                : 'bg-[#FFFDF9] border border-[#E8E0D0] text-[#6B7A74]'
                            }`}
                          >
                            {d} días
                          </button>
                        ))}
                      </div>
                      <input
                        type="number"
                        min="1"
                        max="310"
                        value={gestationDays}
                        onChange={e => setGestationDays(e.target.value)}
                        className="w-full px-3 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] font-medium text-[#173B33]"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-[#173B33] mb-1">Veterinario / Técnico</label>
                    <input
                      type="text"
                      value={technician}
                      onChange={e => setTechnician(e.target.value)}
                      placeholder="Dr. Ricardo Rivas"
                      className="w-full px-3 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                    />
                  </div>
                </div>
              ) : eventType === 'heat' ? (
                <div className="space-y-3 bg-[#FAF6EF] p-3.5 rounded-[14px] border border-[#E8E0D0]">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Hora observada</label>
                      <input
                        type="time"
                        value={heatTime}
                        onChange={e => setHeatTime(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Responsable</label>
                      <input
                        type="text"
                        value={technician}
                        onChange={e => setTechnician(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#173B33] mb-1">Signos de celo</label>
                    <input
                      type="text"
                      value={heatSigns}
                      onChange={e => setHeatSigns(e.target.value)}
                      placeholder="Moco cervical, monta pasiva, edema vulvar..."
                      className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                    />
                  </div>
                </div>
              ) : eventType === 'calving' ? (
                <div className="space-y-3 bg-[#FAF6EF] p-3.5 rounded-[14px] border border-[#E8E0D0]">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Tipo de parto</label>
                      <select
                        value={calvingEase}
                        onChange={e => setCalvingEase(e.target.value as any)}
                        className="w-full px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                      >
                        <option value="easy">Normal</option>
                        <option value="assisted">Asistido</option>
                        <option value="dystocic">Distócico</option>
                        <option value="cesarean">Cesárea</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Madre</label>
                      <select
                        value={maternalOutcome}
                        onChange={e => setMaternalOutcome(e.target.value as MaternalOutcome)}
                        className="w-full px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                      >
                        <option value="sana">Sana</option>
                        <option value="retenida">Retención placenta</option>
                        <option value="complicada">Complicada</option>
                        <option value="fallecida">Fallecida</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Núm. crías</label>
                      <select
                        value={calvesCount}
                        onChange={e => setCalvesCount(Number(e.target.value))}
                        className="w-full px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                      >
                        <option value={1}>1 cría</option>
                        <option value={2}>2 crías (gemelar)</option>
                      </select>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 font-semibold text-[#173B33] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCreateCalves}
                      onChange={e => setAutoCreateCalves(e.target.checked)}
                    />
                    <span>Dar de alta automáticamente la(s) cría(s) en inventario</span>
                  </label>

                  {autoCreateCalves && (
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={calf1Tag}
                          onChange={e => setCalf1Tag(e.target.value)}
                          placeholder="Chapeta cría 1 *"
                          className="px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] font-mono"
                        />
                        <select
                          value={calf1Gender}
                          onChange={e => setCalf1Gender(e.target.value as any)}
                          className="px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                        >
                          <option value="female">Ternera</option>
                          <option value="male">Ternero</option>
                        </select>
                        <input
                          type="number"
                          value={calf1Weight}
                          onChange={e => setCalf1Weight(e.target.value)}
                          placeholder="Peso kg"
                          className="px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                        />
                      </div>

                      {calvesCount === 2 && (
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={calf2Tag}
                            onChange={e => setCalf2Tag(e.target.value)}
                            placeholder="Chapeta cría 2 *"
                            className="px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] font-mono"
                          />
                          <select
                            value={calf2Gender}
                            onChange={e => setCalf2Gender(e.target.value as any)}
                            className="px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                          >
                            <option value="female">Ternera</option>
                            <option value="male">Ternero</option>
                          </select>
                          <input
                            type="number"
                            value={calf2Weight}
                            onChange={e => setCalf2Weight(e.target.value)}
                            placeholder="Peso kg"
                            className="px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : eventType === 'abortion' ? (
                <div className="bg-[#FBE4DF]/50 p-3.5 rounded-[14px] border border-[#F2C0B6]">
                  <label className="block font-semibold text-[#9B3321] mb-1">Causa de la pérdida gestacional</label>
                  <input
                    type="text"
                    value={abortionCause}
                    onChange={e => setAbortionCause(e.target.value)}
                    placeholder="Infecciosa, traumática, neosporosis o desconocida..."
                    className="w-full px-3 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                  />
                </div>
              ) : eventType === 'weaning' ? (
                <div className="grid grid-cols-2 gap-3 bg-[#FAF6EF] p-3.5 rounded-[14px] border border-[#E8E0D0]">
                  <div>
                    <label className="block font-semibold text-[#173B33] mb-1">Cría a destetar (pasa a Levante)</label>
                    <select
                      value={calfToWeanId}
                      onChange={e => setCalfToWeanId(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                    >
                      <option value="">Selecciona cría...</option>
                      {animals
                        .filter((a) => a.currentStage === 'calf' && a.status === 'active')
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.earTagCode} {c.name ? `· ${c.name}` : ''}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#173B33] mb-1">Peso al destete (kg)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={weaningWeightKg}
                      onChange={e => setWeaningWeightKg(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Protocolo / Método</label>
                      <select
                        value={serviceProtocol}
                        onChange={e => setServiceProtocol(e.target.value as ServiceProtocol)}
                        className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                      >
                        <option value="ia_convencional">Inseminación artificial</option>
                        <option value="iatf">IATF (tiempo fijo)</option>
                        <option value="te_fiv">Transferencia embriones / FIV</option>
                        <option value="monta_natural">Monta natural</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Pajillas usadas</label>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={strawsUsed}
                        onChange={e => setStrawsUsed(e.target.value)}
                        className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] font-bold tabular-nums"
                      />
                    </div>
                  </div>

                  {serviceProtocol === 'te_fiv' && (
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={donorId}
                        onChange={e => setDonorId(e.target.value)}
                        placeholder="Vaca donante"
                        className="px-3 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                      />
                      <input
                        type="text"
                        value={embryoOrigin}
                        onChange={e => setEmbryoOrigin(e.target.value)}
                        placeholder="Origen embrión / Lab FIV"
                        className="px-3 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                      />
                    </div>
                  )}

                  {geneticInventory.length > 0 && (
                    <div className="bg-[#EEF4E3]/70 p-2.5 rounded-[10px] border border-[#C5D9A3]">
                      <label className="block font-semibold text-[#173B33] mb-1">
                        Pajilla / Embrión del Termo Genético (descuenta inventario)
                      </label>
                      <select
                        value={selectedGeneticItemId}
                        onChange={e => {
                          setSelectedGeneticItemId(e.target.value);
                          const item = geneticInventory.find(g => g.id === e.target.value);
                          if (item) {
                            setSireCode(item.sireName || item.name);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] text-xs"
                      >
                        <option value="">Entrada manual de pajilla / toro</option>
                        {geneticInventory.map(g => (
                          <option key={g.id} value={g.id}>
                            {g.sireName || g.name} ({g.breed || g.category}) · Disp: {g.stock} {g.unit}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {animals.some(a => a.gender === 'male' && a.status === 'active') && (
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">
                        Reproductor registrado del hato (chequeo de consanguinidad)
                      </label>
                      <select
                        value={selectedSireAnimalId}
                        onChange={e => {
                          setSelectedSireAnimalId(e.target.value);
                          const bull = animals.find(a => a.id === e.target.value);
                          if (bull) setSireCode(bull.earTagCode);
                        }}
                        className="w-full px-2.5 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] text-xs"
                      >
                        <option value="">Sin vincular a ficha de toro interno</option>
                        {animals
                          .filter(a => a.gender === 'male' && a.status === 'active')
                          .map(b => (
                            <option key={b.id} value={b.id}>
                              {b.earTagCode} {b.name ? `· ${b.name}` : ''}
                            </option>
                          ))}
                      </select>
                      {inbreedingCheck && inbreedingCheck.coefficientPct > 0 && (
                        <div className="mt-1.5 p-2 rounded-[8px] bg-[#FBE4DF] border border-[#F2C0B6] text-[11px] font-semibold text-[#9B3321]">
                          Alerta de consanguinidad ({inbreedingCheck.coefficientPct}%): comparte ancestros (
                          {inbreedingCheck.sharedAncestors.map(s => s.label).join(', ')}).
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Toro / Pajilla Semen</label>
                      <input
                        type="text"
                        value={sireCode}
                        onChange={e => setSireCode(e.target.value)}
                        placeholder="ej. STRAW-HOL-990"
                        className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Técnico / Inseminador</label>
                      <input
                        type="text"
                        value={technician}
                        onChange={e => setTechnician(e.target.value)}
                        placeholder="Dr. Ricardo Rivas"
                        className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                      />
                    </div>
                  </div>

                  {(eventType === 'insemination' || eventType === 'bull_service') && (
                    <div className="bg-[#FAF6EF] p-3 rounded-[12px] border border-[#E8E0D0]">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="font-semibold text-[#173B33]">
                          Duración de gestación (días)
                        </label>
                        <span className="text-[11px] text-[#6B7A74]">
                          Predeterminado finca: {farmGestationDefault}d
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={100}
                          max={400}
                          value={gestationDurationOverride}
                          onChange={e => setGestationDurationOverride(e.target.value)}
                          className="w-20 px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] font-bold tabular-nums text-[#173B33]"
                        />
                        {['285', '283', '292'].map(d => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setGestationDurationOverride(d)}
                            className={`px-2 py-1 rounded-[8px] text-[11px] font-semibold border ${
                              gestationDurationOverride === d
                                ? 'bg-[#C5D9A3] text-[#173B33] border-[#9BB677]'
                                : 'bg-[#FFFDF9] text-[#6B7A74] border-[#E8E0D0]'
                            }`}
                          >
                            {d}d
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block font-semibold text-[#173B33] mb-1">Notas clínicas (opcional)</label>
                <input
                  type="text"
                  value={eventNotes}
                  onChange={e => setEventNotes(e.target.value)}
                  placeholder="Hallazgos, cuerpo lúteo, condición ovárica..."
                  className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                />
              </div>

              <div className="pt-3 border-t border-[#E8E0D0] flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowEventModal(false)}
                  className="px-4 py-2 font-semibold text-[#6B7A74] hover:bg-[#FAF6EF] rounded-[10px] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingEvent || animals.length === 0}
                  className="px-5 py-2 font-semibold bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] rounded-[10px] shadow-2xs transition-colors inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isSavingEvent && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{eventType === 'pregnancy_check' ? 'Guardar chequeo' : 'Guardar evento'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
