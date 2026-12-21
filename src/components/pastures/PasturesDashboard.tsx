import React, { useMemo, useState, useEffect } from 'react';
import {
  Sprout,
  Plus,
  Zap,
  Fence,
  Droplets,
  MapPin,
  Navigation,
  Ruler,
  Scale,
  CalendarClock,
  Tractor,
  FileSpreadsheet,
  FileText,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  X,
  Loader2,
  CloudRain,
  FlaskConical
} from 'lucide-react';
import type { RainfallRecord, SoilAnalysisRecord } from '../../types/financePro';
import { evaluateClimateAlert } from '../../services/herdIntelligenceService';
import type {
  Animal,
  Farm,
  Lot,
  Pasture,
  PastureAforoRecord,
  PastureAgronomicEvent,
  PastureAgronomicEventType,
  PastureCulturalLaborSubType,
  PastureForageSpecies,
  PastureRotationRecord,
} from '../../types/animal';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { GpsService } from '../../services/gpsService';
import {
  calculateAforoMetrics,
  calculateGeodesicAreaHectares,
  calculateHerdUgg,
  convertAreaToHectares,
  detectRotationOverlaps,
  evaluatePastureRotationStatus,
  hectaresToFanegadas,
} from '../../services/pastureEngine';
import { generateId } from '../../utils/id';

interface PasturesDashboardProps {
  pastures: Pasture[];
  lots: Lot[];
  animals: Animal[];
  farm?: Farm;
  currentFarmId: string;
  onRefresh: () => void;
  onExportExcel?: () => void;
  onExportPdf?: () => void;
}

const CUNDIBOYACENSE_FORAGES: Array<{ name: string; group: 'graminea' | 'leguminosa' }> = [
  { name: 'Kikuyo (Cenchrus clandestinus)', group: 'graminea' },
  { name: 'Raigrás perenne / anual', group: 'graminea' },
  { name: 'Azul orchoro', group: 'graminea' },
  { name: 'Falsa poa', group: 'graminea' },
  { name: 'Trébol blanco', group: 'leguminosa' },
  { name: 'Trébol rojo', group: 'leguminosa' },
  { name: 'Alfalfa', group: 'leguminosa' },
  { name: 'Avena forrajera', group: 'graminea' },
  { name: 'Brachiaria / Estrella', group: 'graminea' },
];

const CULTURAL_SUBTYPE_LABELS: Record<PastureCulturalLaborSubType, string> = {
  renovador: 'Renovador de praderas',
  rotovador: 'Rotovador',
  rastrillo: 'Rastrillo / Pase',
  subsolador: 'Subsolador',
  intersiembra: 'Intersiembra',
  encalado: 'Encalado / Enmienda',
  otro: 'Otra labor cultural',
};

const AGRONOMIC_TYPE_LABELS: Record<PastureAgronomicEventType, string> = {
  fertilization: 'Fertilización',
  pest_control: 'Control de plagas',
  weed_control: 'Control de malezas',
  irrigation: 'Riego',
  cultural_labor: 'Labor cultural',
};

const FENCING_LABELS: Record<'fixed' | 'electric' | 'mixed', string> = {
  fixed: 'Cerca fija',
  electric: 'Cerca eléctrica / franja',
  mixed: 'Mixta (fija + eléctrica)',
};

export const PasturesDashboard: React.FC<PasturesDashboardProps> = ({
  pastures,
  lots,
  animals,
  farm,
  currentFarmId,
  onRefresh,
  onExportExcel,
  onExportPdf,
}) => {
  const [selectedPastureId, setSelectedPastureId] = useState<string>(pastures[0]?.id || '');
  const [viewSection, setViewSection] = useState<'paddocks' | 'soils_rain'>('paddocks');
  const [detailTab, setDetailTab] = useState<'rotations' | 'aforos' | 'labors'>('rotations');
  const [soilPastureName, setSoilPastureName] = useState(pastures[0]?.name || 'Potrero Principal');

  useEffect(() => {
    if (!selectedPastureId || !pastures.some(p => p.id === selectedPastureId)) {
      setSelectedPastureId(pastures[0]?.id || '');
    }
  }, [pastures, selectedPastureId]);

  useEffect(() => {
    if (pastures.length > 0 && soilPastureName === 'Potrero Principal') {
      setSoilPastureName(pastures[0].name);
    }
  }, [pastures, soilPastureName]);
  const [soilDate, setSoilDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [soilPh, setSoilPh] = useState('5.6');
  const [soilMoPct, setSoilMoPct] = useState('6.2');
  const [soilLimeKg, setSoilLimeKg] = useState('1000');
  const [soilLab, setSoilLab] = useState('Agrosavia / Lab. Regional');
  const [rainDate, setRainDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [rainMm, setRainMm] = useState('14');
  const [rainNotes, setRainNotes] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingPasture, setEditingPasture] = useState<Pasture | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Pasture Create / Edit modal state
  const [pName, setPName] = useState('');
  const [pAreaValue, setPAreaValue] = useState('4');
  const [pAreaUnit, setPAreaUnit] = useState<'ha' | 'fanegadas'>('ha');
  const [pFencing, setPFencing] = useState<'fixed' | 'electric' | 'mixed'>('electric');
  const [pTargetRest, setPTargetRest] = useState('38');
  const [pWaterSources, setPWaterSources] = useState('Bebedero automático');
  const [pForages, setPForages] = useState<PastureForageSpecies[]>([
    { name: 'Kikuyo (Cenchrus clandestinus)', group: 'graminea', percentage: 80 },
    { name: 'Trébol blanco', group: 'leguminosa', percentage: 20 },
  ]);
  const [pGpsLat, setPGpsLat] = useState('');
  const [pGpsLng, setPGpsLng] = useState('');
  const [pPolygonPoints, setPPolygonPoints] = useState<Array<{ latitude: number; longitude: number }>>([]);
  const [vertexLat, setVertexLat] = useState('');
  const [vertexLng, setVertexLng] = useState('');
  const [gpsBusy, setGpsBusy] = useState(false);

  // Aforo form state
  const [aforoDate, setAforoDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [aforoMethod, setAforoMethod] = useState<'marco_1m2' | 'marco_025m2' | 'visual'>('marco_025m2');
  const [aforoSamplesText, setAforoSamplesText] = useState('0.55, 0.62, 0.48');
  const [aforoDryMatter, setAforoDryMatter] = useState('20');
  const [aforoUtilization, setAforoUtilization] = useState('65');
  const [aforoOccupationDays, setAforoOccupationDays] = useState('3');
  const [aforoNotes, setAforoNotes] = useState('');

  // Rotation form state
  const [rotLotId, setRotLotId] = useState('');
  const [rotMode, setRotMode] = useState<'cerca_electrica' | 'rotacional_fijo' | 'alterno'>('cerca_electrica');
  const [rotEntryDate, setRotEntryDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [rotExitDate, setRotExitDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().split('T')[0];
  });
  const [rotNotes, setRotNotes] = useState('');

  // Agronomic labor form state
  const [labDate, setLabDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [labType, setLabType] = useState<PastureAgronomicEventType>('fertilization');
  const [labSubType, setLabSubType] = useState<PastureCulturalLaborSubType>('renovador');
  const [labProduct, setLabProduct] = useState('');
  const [labDose, setLabDose] = useState('');
  const [labWaterSource, setLabWaterSource] = useState('');
  const [labHours, setLabHours] = useState('');
  const [labCost, setLabCost] = useState('');
  const [labNotes, setLabNotes] = useState('');

  const todayStr = new Date().toISOString().split('T')[0];
  const activePasture = useMemo(
    () => pastures.find(p => p.id === selectedPastureId) || pastures[0] || null,
    [pastures, selectedPastureId]
  );

  const summary = useMemo(() => {
    let totalHa = 0;
    let occupied = 0;
    let ready = 0;
    let resting = 0;
    let totalUggCapacity = 0;
    let totalUsableDmKg = 0;

    for (const p of pastures) {
      totalHa += p.areaHectares || 0;
      totalUggCapacity += p.capacityAnimalUnits || 0;
      const latestAforo = p.aforos?.[p.aforos.length - 1];
      if (latestAforo) totalUsableDmKg += latestAforo.usableDryMatterKg;
      const ev = evaluatePastureRotationStatus(p, todayStr);
      if (ev.state === 'occupied_ok' || ev.state === 'occupied_overdue') occupied += 1;
      else if (ev.state === 'ready_to_graze') ready += 1;
      else resting += 1;
    }

    const activeAnimals = animals.filter(a => a.status === 'active');
    const herdUgg = calculateHerdUgg(activeAnimals);
    const uggPerHa = totalHa > 0 ? Number((herdUgg / totalHa).toFixed(2)) : 0;

    return {
      totalHa: Number(totalHa.toFixed(2)),
      totalFanegadas: hectaresToFanegadas(totalHa),
      occupied,
      ready,
      resting,
      totalUggCapacity: Number(totalUggCapacity.toFixed(1)),
      herdUgg,
      uggPerHa,
      totalUsableDmKg: Math.round(totalUsableDmKg),
    };
  }, [pastures, animals, todayStr]);

  const parsedAforoPreview = useMemo(() => {
    const rawNums = aforoSamplesText
      .split(/[\s,;]+/)
      .map(s => Number(s.trim()))
      .filter(n => Number.isFinite(n) && n > 0);
    // 0.25m2 frame multiplies sample kg by 4 to normalize to kg/m2
    const samplesKgPerM2 = aforoMethod === 'marco_025m2' ? rawNums.map(n => n * 4) : rawNums;
    return {
      samplesKgPerM2,
      metrics: calculateAforoMetrics({
        samplesKgPerM2,
        dryMatterPct: Number(aforoDryMatter) || 20,
        areaHectares: activePasture?.areaHectares || 1,
        utilizationPct: Number(aforoUtilization) || 65,
        occupationDays: Number(aforoOccupationDays) || 1,
      }),
    };
  }, [aforoSamplesText, aforoMethod, aforoDryMatter, aforoUtilization, aforoOccupationDays, activePasture]);

  const geodesicAreaHa = useMemo(
    () => calculateGeodesicAreaHectares(pPolygonPoints),
    [pPolygonPoints]
  );

  const climateAlert = useMemo(
    () => evaluateClimateAlert(farm?.rainfallLogs || [], todayStr),
    [farm?.rainfallLogs, todayStr]
  );

  const handleSaveSoilAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farm) return;
    const rec: SoilAnalysisRecord = {
      id: generateId('soil'),
      date: soilDate,
      pastureName: soilPastureName.trim() || 'Predio general',
      labName: soilLab.trim() || undefined,
      ph: Number(soilPh) || 5.5,
      organicMatterPct: soilMoPct ? Number(soilMoPct) : undefined,
      limeRecommendationKgHa: soilLimeKg ? Number(soilLimeKg) : undefined,
    };
    await saveEntityWithOutbox(db.farms, 'farm', 'update', {
      ...farm,
      soilAnalyses: [...(farm.soilAnalyses || []), rec],
      updatedAt: Date.now(),
    });
    setFeedback(`Análisis de suelo guardado para "${rec.pastureName}" (pH ${rec.ph}).`);
    onRefresh();
  };

  const handleSaveRainfall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farm) return;
    const mm = Number(rainMm);
    if (!Number.isFinite(mm) || mm < 0) return;
    const rec: RainfallRecord = {
      id: generateId('rain'),
      date: rainDate,
      millimeters: mm,
      notes: rainNotes.trim() || undefined,
    };
    await saveEntityWithOutbox(db.farms, 'farm', 'update', {
      ...farm,
      rainfallLogs: [...(farm.rainfallLogs || []), rec],
      updatedAt: Date.now(),
    });
    setRainNotes('');
    setFeedback(`Pluviometría registrada: ${mm} mm el ${rainDate}.`);
    onRefresh();
  };

  const openCreateModal = () => {
    setEditingPasture(null);
    setPName('');
    setPAreaUnit(farm?.areaUnit || 'ha');
    setPAreaValue(farm?.areaUnit === 'fanegadas' ? '6' : '4');
    setPFencing('electric');
    setPTargetRest('38');
    setPWaterSources('Bebedero automático');
    setPForages([
      { name: 'Kikuyo (Cenchrus clandestinus)', group: 'graminea', percentage: 80 },
      { name: 'Trébol blanco', group: 'leguminosa', percentage: 20 },
    ]);
    setPGpsLat(farm?.gpsCoordinates ? String(farm.gpsCoordinates.latitude) : '');
    setPGpsLng(farm?.gpsCoordinates ? String(farm.gpsCoordinates.longitude) : '');
    setPPolygonPoints([]);
    setErrorMsg(null);
    setIsFormOpen(true);
  };

  const openEditModal = (p: Pasture) => {
    setEditingPasture(p);
    const unit = p.areaUnit || farm?.areaUnit || 'ha';
    setPAreaUnit(unit);
    setPAreaValue(
      unit === 'fanegadas' ? String(hectaresToFanegadas(p.areaHectares)) : String(p.areaHectares)
    );
    setPName(p.name);
    setPFencing(p.fencingType || 'fixed');
    setPTargetRest(String(p.targetRestDays ?? 35));
    setPWaterSources((p.waterSources || []).join(', '));
    setPForages(
      p.forageSpecies && p.forageSpecies.length > 0
        ? p.forageSpecies
        : [{ name: p.grassType || 'Kikuyo', group: 'graminea', percentage: 100 }]
    );
    setPGpsLat(p.gpsCoordinates ? String(p.gpsCoordinates.latitude) : '');
    setPGpsLng(p.gpsCoordinates ? String(p.gpsCoordinates.longitude) : '');
    setPPolygonPoints(p.polygonPoints || []);
    setErrorMsg(null);
    setIsFormOpen(true);
  };

  const handleCapturePastureGps = async (addAsVertex: boolean) => {
    setGpsBusy(true);
    setErrorMsg(null);
    try {
      const coords = await GpsService.getCurrentLocation();
      if (addAsVertex) {
        setPPolygonPoints(prev => [...prev, { latitude: coords.latitude, longitude: coords.longitude }]);
      } else {
        setPGpsLat(String(coords.latitude));
        setPGpsLng(String(coords.longitude));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo obtener ubicación GPS.');
    } finally {
      setGpsBusy(false);
    }
  };

  const handleAddManualVertex = () => {
    const lat = Number(vertexLat);
    const lng = Number(vertexLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setErrorMsg('Ingresa coordenadas válidas de latitud y longitud para agregar el vértice.');
      return;
    }
    setPPolygonPoints(prev => [...prev, { latitude: lat, longitude: lng }]);
    setVertexLat('');
    setVertexLng('');
    setErrorMsg(null);
  };

  const handleSavePasture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) {
      setErrorMsg('El nombre del potrero es obligatorio.');
      return;
    }
    const targetFarmId = currentFarmId !== 'all' ? currentFarmId : farm?.id || 'farm-1';
    const areaHa = convertAreaToHectares(Number(pAreaValue) || 0, pAreaUnit);
    if (areaHa <= 0) {
      setErrorMsg('El área del potrero debe ser mayor a 0.');
      return;
    }

    const cleanForages = pForages.filter(f => f.name.trim() && f.percentage > 0);
    const grassSummary = cleanForages.map(f => f.name.split(' (')[0]).join(' + ') || 'Kikuyo';
    const latNum = pGpsLat.trim() ? Number(pGpsLat) : undefined;
    const lngNum = pGpsLng.trim() ? Number(pGpsLng) : undefined;
    const now = Date.now();

    const record: Pasture = {
      ...(editingPasture || {}),
      id: editingPasture?.id || generateId('pas'),
      farmId: editingPasture?.farmId || targetFarmId,
      name: pName.trim(),
      areaHectares: areaHa,
      areaUnit: pAreaUnit,
      grassType: grassSummary,
      fencingType: pFencing,
      capacityAnimalUnits: editingPasture?.capacityAnimalUnits ?? Number((areaHa * 2.5).toFixed(1)),
      restingDays: editingPasture?.restingDays ?? 35,
      targetRestDays: Number(pTargetRest) || 35,
      status: editingPasture?.status ?? 'resting',
      forageSpecies: cleanForages,
      waterSources: pWaterSources
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
      gpsCoordinates:
        latNum !== undefined && lngNum !== undefined && Number.isFinite(latNum) && Number.isFinite(lngNum)
          ? { latitude: latNum, longitude: lngNum }
          : undefined,
      polygonPoints: pPolygonPoints.length >= 3 ? pPolygonPoints : undefined,
      updatedAt: now,
    };

    await saveEntityWithOutbox(
      db.pastures,
      'pasture',
      editingPasture ? 'update' : 'create',
      record
    );
    setSelectedPastureId(record.id);
    setIsFormOpen(false);
    setFeedback(`Potrero "${record.name}" guardado correctamente.`);
    onRefresh();
  };

  const handleSaveAforo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePasture) return;
    if (parsedAforoPreview.samplesKgPerM2.length === 0) {
      setErrorMsg('Ingresa al menos una muestra numérica positiva (en kg).');
      return;
    }

    const newAforo: PastureAforoRecord = {
      id: generateId('aforo'),
      date: aforoDate,
      method: aforoMethod,
      samplesKgPerM2: parsedAforoPreview.samplesKgPerM2,
      avgGreenForageKgPerM2: parsedAforoPreview.metrics.avgGreenForageKgPerM2,
      greenForageKgPerHa: parsedAforoPreview.metrics.greenForageKgPerHa,
      dryMatterPct: Number(aforoDryMatter) || 20,
      utilizationPct: Number(aforoUtilization) || 65,
      usableDryMatterKg: parsedAforoPreview.metrics.usableDryMatterKg,
      estimatedCapacityUgg: parsedAforoPreview.metrics.estimatedCapacityUgg,
      notes: aforoNotes.trim() || undefined,
    };

    const updated: Pasture = {
      ...activePasture,
      aforos: [...(activePasture.aforos || []), newAforo],
      capacityAnimalUnits: newAforo.estimatedCapacityUgg,
      updatedAt: Date.now(),
    };

    await saveEntityWithOutbox(db.pastures, 'pasture', 'update', updated);
    setErrorMsg(null);
    setAforoNotes('');
    setFeedback(
      `Aforo registrado en ${activePasture.name}: ${newAforo.greenForageKgPerHa.toLocaleString('es-CO')} kg FV/ha · Capacidad ${newAforo.estimatedCapacityUgg} UGG.`
    );
    onRefresh();
  };

  const handleStartRotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePasture) return;
    if (rotExitDate < rotEntryDate) {
      setErrorMsg('La fecha de salida planeada no puede ser anterior a la entrada.');
      return;
    }

    const overlaps = detectRotationOverlaps(activePasture.rotations || [], {
      entryDate: rotEntryDate,
      plannedExitDate: rotExitDate,
    });
    if (overlaps.length > 0) {
      setErrorMsg(
        `Choque de rotación detectado con ingreso del ${overlaps[0].entryDate} (${overlaps[0].lotName || 'Lote'}). Cierra o ajusta las fechas.`
      );
      return;
    }

    const selectedLot = lots.find(l => l.id === rotLotId);
    const lotAnimals = selectedLot
      ? animals.filter(a => a.status === 'active' && a.lotId === selectedLot.id)
      : [];
    const herdUgg = calculateHerdUgg(lotAnimals);

    const newRot: PastureRotationRecord = {
      id: generateId('rot'),
      lotId: selectedLot?.id,
      lotName: selectedLot?.name || 'Hato / Grupo en franja',
      animalCount: lotAnimals.length,
      herdUgg,
      grazingMode: rotMode,
      entryDate: rotEntryDate,
      plannedExitDate: rotExitDate,
      notes: rotNotes.trim() || undefined,
    };

    const updatedPasture: Pasture = {
      ...activePasture,
      status: 'occupied',
      restingDays: 0,
      lastRotatedDate: rotEntryDate,
      rotations: [...(activePasture.rotations || []), newRot],
      updatedAt: Date.now(),
    };

    await saveEntityWithOutbox(db.pastures, 'pasture', 'update', updatedPasture);

    if (selectedLot) {
      const updatedLot: Lot = {
        ...selectedLot,
        pastureId: activePasture.id,
        updatedAt: Date.now(),
      };
      await saveEntityWithOutbox(db.lots, 'lot', 'update', updatedLot);

      for (const animal of lotAnimals) {
        const nextHistory = [...(animal.locationHistory || [])];
        if (nextHistory.length > 0 && !nextHistory[nextHistory.length - 1].exitDate) {
          nextHistory[nextHistory.length - 1] = {
            ...nextHistory[nextHistory.length - 1],
            exitDate: rotEntryDate,
          };
        }
        nextHistory.push({
          farmId: animal.farmId,
          lotId: selectedLot.id,
          pastureId: activePasture.id,
          entryDate: rotEntryDate,
          reason: `Rotación a ${activePasture.name}`,
        });

        await saveEntityWithOutbox(db.animals, 'animal', 'update', {
          ...animal,
          pastureId: activePasture.id,
          locationHistory: nextHistory,
          updatedAt: Date.now(),
          version: (animal.version || 1) + 1,
        });
      }
    }

    setErrorMsg(null);
    setRotNotes('');
    setFeedback(`Rotación iniciada en ${activePasture.name} (${newRot.lotName}).`);
    onRefresh();
  };

  const handleCloseActiveRotation = async (rotation: PastureRotationRecord) => {
    if (!activePasture) return;
    const updatedRotations = (activePasture.rotations || []).map(r =>
      r.id === rotation.id ? { ...r, actualExitDate: todayStr } : r
    );
    const updated: Pasture = {
      ...activePasture,
      status: 'resting',
      restingDays: 0,
      lastRotatedDate: todayStr,
      rotations: updatedRotations,
      updatedAt: Date.now(),
    };
    await saveEntityWithOutbox(db.pastures, 'pasture', 'update', updated);
    setFeedback(`${activePasture.name} pasó a descanso el ${todayStr}.`);
    onRefresh();
  };

  const handleSaveLabor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePasture) return;
    const event: PastureAgronomicEvent = {
      id: generateId('agro'),
      date: labDate,
      type: labType,
      subType: labType === 'cultural_labor' ? labSubType : undefined,
      productOrSpecies: labProduct.trim() || undefined,
      dosePerHa: labDose.trim() || undefined,
      waterSource: labType === 'irrigation' ? labWaterSource.trim() || undefined : undefined,
      irrigationHours: labType === 'irrigation' && labHours ? Number(labHours) : undefined,
      cost: labCost ? Number(labCost) : undefined,
      notes: labNotes.trim() || undefined,
    };

    const updated: Pasture = {
      ...activePasture,
      agronomicEvents: [...(activePasture.agronomicEvents || []), event],
      updatedAt: Date.now(),
    };
    await saveEntityWithOutbox(db.pastures, 'pasture', 'update', updated);
    setLabProduct('');
    setLabDose('');
    setLabWaterSource('');
    setLabHours('');
    setLabCost('');
    setLabNotes('');
    setFeedback(`Labor "${AGRONOMIC_TYPE_LABELS[labType]}" registrada en ${activePasture.name}.`);
    onRefresh();
  };

  const renderStatusBadge = (pasture: Pasture) => {
    const ev = evaluatePastureRotationStatus(pasture, todayStr);
    if (ev.state === 'occupied_overdue') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FBE4DF] text-[#9B3321]">
          <AlertTriangle className="w-3 h-3" /> Salida vencida
        </span>
      );
    }
    if (ev.state === 'occupied_ok') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#EEF4E3] text-[#2F5D3A]">
          <Zap className="w-3 h-3" /> En pastoreo ({ev.daysInState}d)
        </span>
      );
    }
    if (ev.state === 'ready_to_graze') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#D8E7F6] text-[#1D4F7A]">
          <CheckCircle2 className="w-3 h-3" /> Listo ({ev.daysInState}d descanso)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FAF6EF] text-[#6B7A74] border border-[#E8E0D0]">
        <CalendarClock className="w-3 h-3" /> Descanso ({ev.daysInState}/{pasture.targetRestDays ?? 35}d)
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#173B33]">
            Potreros, Praderas y Rotaciones
          </h2>
          <p className="text-xs text-[#6B7A74]">
            Aforos, carga UGG, franjas con cerca eléctrica, forrajes y labores culturales del predio
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onExportExcel && (
            <button
              type="button"
              onClick={onExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-[10px] bg-[#FFFDF9] border border-[#E8E0D0] text-[#173B33] hover:bg-[#FAF6EF]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#2F5D3A]" />
              <span>Excel</span>
            </button>
          )}
          {onExportPdf && (
            <button
              type="button"
              onClick={onExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-[10px] bg-[#FFFDF9] border border-[#E8E0D0] text-[#173B33] hover:bg-[#FAF6EF]"
            >
              <FileText className="w-3.5 h-3.5 text-[#C8602F]" />
              <span>PDF</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] shadow-2xs"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo potrero</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-[12px] bg-[#EEF4E3] border border-[#C5D9A3] text-xs font-semibold text-[#2F5D3A] flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-[#2F5D3A]">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPIs Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#6B7A74]">
            <span>Área en praderas</span>
            <Ruler className="w-4 h-4 text-[#2F5D3A]" />
          </div>
          <p className="font-display text-xl font-bold text-[#173B33] mt-1 tabular-nums">
            {summary.totalHa} ha
          </p>
          <p className="text-[11px] text-[#6B7A74] tabular-nums">
            {summary.totalFanegadas} fanegadas · {pastures.length} potreros
          </p>
        </div>

        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#6B7A74]">
            <span>Estado de rotación</span>
            <Sprout className="w-4 h-4 text-[#0F3D36]" />
          </div>
          <p className="font-display text-xl font-bold text-[#173B33] mt-1 tabular-nums">
            {summary.occupied} ocup. / {summary.ready} listos
          </p>
          <p className="text-[11px] text-[#6B7A74] tabular-nums">
            {summary.resting} en descanso programado
          </p>
        </div>

        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#6B7A74]">
            <span>Carga del hato vs Aforo</span>
            <Scale className="w-4 h-4 text-[#C8602F]" />
          </div>
          <p className="font-display text-xl font-bold text-[#173B33] mt-1 tabular-nums">
            {summary.herdUgg} / {summary.totalUggCapacity} UGG
          </p>
          <p className="text-[11px] text-[#6B7A74] tabular-nums">
            Carga actual: {summary.uggPerHa} UGG/ha (base 450 kg)
          </p>
        </div>

        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[16px] p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#6B7A74]">
            <span>Forraje útil aforado</span>
            <Tractor className="w-4 h-4 text-[#2F5D3A]" />
          </div>
          <p className="font-display text-xl font-bold text-[#173B33] mt-1 tabular-nums">
            {summary.totalUsableDmKg.toLocaleString('es-CO')} kg MS
          </p>
          <p className="text-[11px] text-[#6B7A74]">Suma del último aforo por potrero</p>
        </div>
      </div>

      {/* Section Switch: Paddocks vs Soils & Rainfall */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setViewSection('paddocks')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold border ${
            viewSection === 'paddocks'
              ? 'bg-[#0F3D36] text-[#FFFDF9] border-[#0F3D36]'
              : 'bg-[#FFFDF9] text-[#173B33] border-[#E8E0D0]'
          }`}
        >
          <Sprout className="w-3.5 h-3.5" />
          <span>Potreros y Rotaciones ({pastures.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setViewSection('soils_rain')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] text-xs font-bold border ${
            viewSection === 'soils_rain'
              ? 'bg-[#0F3D36] text-[#FFFDF9] border-[#0F3D36]'
              : 'bg-[#FFFDF9] text-[#173B33] border-[#E8E0D0]'
          }`}
        >
          <CloudRain className="w-3.5 h-3.5" />
          <span>Suelos y Pluviometría ({(farm?.soilAnalyses || []).length + (farm?.rainfallLogs || []).length})</span>
        </button>
      </div>

      {viewSection === 'soils_rain' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          {/* Soil Analysis */}
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[20px] p-4 sm:p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-[#2F5D3A]" />
              <span>Análisis de Suelos y Enmiendas</span>
            </h3>
            <form onSubmit={handleSaveSoilAnalysis} className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={soilPastureName}
                onChange={e => setSoilPastureName(e.target.value)}
                placeholder="Potrero / Lote *"
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
                required
              />
              <input
                type="date"
                value={soilDate}
                onChange={e => setSoilDate(e.target.value)}
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
              />
              <input
                type="number"
                step="0.1"
                value={soilPh}
                onChange={e => setSoilPh(e.target.value)}
                placeholder="pH (ej. 5.6)"
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
              <input
                type="number"
                step="0.1"
                value={soilMoPct}
                onChange={e => setSoilMoPct(e.target.value)}
                placeholder="% Materia Orgánica"
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
              <input
                type="number"
                value={soilLimeKg}
                onChange={e => setSoilLimeKg(e.target.value)}
                placeholder="Cal recom. (kg/ha)"
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
              <input
                type="text"
                value={soilLab}
                onChange={e => setSoilLab(e.target.value)}
                placeholder="Laboratorio"
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
              />
              <button
                type="submit"
                className="col-span-2 py-2 rounded-[10px] bg-[#0F3D36] text-[#FFFDF9] font-bold"
              >
                Guardar análisis de suelo
              </button>
            </form>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {(farm?.soilAnalyses || []).length === 0 ? (
                <p className="text-[#6B7A74] italic">No hay análisis de suelos registrados.</p>
              ) : (
                [...(farm?.soilAnalyses || [])].reverse().map(sa => (
                  <div key={sa.id} className="p-2.5 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] flex justify-between">
                    <span><strong>{sa.pastureName}</strong> ({sa.date}) · {sa.labName || 'Lab'}</span>
                    <span className="font-bold text-[#2F5D3A] tabular-nums">
                      pH {sa.ph} · MO {sa.organicMatterPct ?? '—'}%
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Rainfall & Climate */}
          <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[20px] p-4 sm:p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#173B33] flex items-center gap-2">
              <CloudRain className="w-4 h-4 text-[#0F3D36]" />
              <span>Registro de Precipitaciones (Pluviómetro)</span>
            </h3>
            {climateAlert?.hasAlert && (
              <div className="p-2.5 rounded-[10px] bg-[#FDF3DC] border border-[#F0D79E] text-[#7D5708]">
                <strong className="block">{climateAlert.title}</strong>
                <span>{climateAlert.detail}</span>
              </div>
            )}
            <form onSubmit={handleSaveRainfall} className="grid grid-cols-3 gap-2.5">
              <input
                type="date"
                value={rainDate}
                onChange={e => setRainDate(e.target.value)}
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
              />
              <input
                type="number"
                step="0.5"
                min="0"
                value={rainMm}
                onChange={e => setRainMm(e.target.value)}
                placeholder="Lluvia (mm)"
                className="px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px] tabular-nums"
              />
              <button
                type="submit"
                className="py-2 rounded-[10px] bg-[#C8602F] text-[#FFFDF9] font-bold"
              >
                Registrar lluvia
              </button>
              <input
                type="text"
                value={rainNotes}
                onChange={e => setRainNotes(e.target.value)}
                placeholder="Observaciones (ej. helada ligera al amanecer / aguacero fuerte)"
                className="col-span-3 px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[9px]"
              />
            </form>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {(farm?.rainfallLogs || []).length === 0 ? (
                <p className="text-[#6B7A74] italic">No hay mediciones de lluvia registradas.</p>
              ) : (
                [...(farm?.rainfallLogs || [])].reverse().map(rl => (
                  <div key={rl.id} className="p-2.5 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] flex justify-between">
                    <span>{rl.date} {rl.notes ? `· ${rl.notes}` : ''}</span>
                    <span className="font-bold text-[#0F3D36] tabular-nums">{rl.millimeters} mm</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
      <>
      {/* Main Layout: Pasture Selector + Active Detail Panel */}
      {pastures.length === 0 ? (
        <div className="bg-[#FFFDF9] border border-[#E8E0D0] rounded-[20px] p-8 text-center space-y-3">
          <Sprout className="w-10 h-10 text-[#2F5D3A] mx-auto" />
          <h3 className="font-display text-base font-bold text-[#173B33]">
            Aún no hay potreros registrados en este predio
          </h3>
          <p className="text-xs text-[#6B7A74] max-w-md mx-auto">
            Registra tus divisiones de cerca fija o cerca eléctrica, sus forrajes (kikuyo, raigrás, trébol) y lleva el control de aforos y rotaciones.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-[10px] bg-[#C8602F] text-[#FFFDF9]"
          >
            <Plus className="w-4 h-4" /> Crear primer potrero
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left column: Pasture list */}
          <div className="lg:col-span-5 space-y-2.5">
            {pastures.map(p => {
              const isSelected = activePasture?.id === p.id;
              const latestAforo = p.aforos?.[p.aforos.length - 1];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPastureId(p.id)}
                  className={`w-full text-left p-4 rounded-[16px] border transition-colors ${
                    isSelected
                      ? 'bg-[#FFFDF9] border-[#0F3D36] ring-1 ring-[#0F3D36]/20 shadow-xs'
                      : 'bg-[#FFFDF9] border-[#E8E0D0] hover:border-[#0F3D36]/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-sm text-[#173B33]">{p.name}</h3>
                      <p className="text-[11px] text-[#6B7A74] mt-0.5">{p.grassType || 'Forraje mixto'}</p>
                    </div>
                    {renderStatusBadge(p)}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-[#173B33]">
                    <span className="px-2 py-0.5 rounded-[8px] bg-[#FAF6EF] border border-[#E8E0D0] font-semibold tabular-nums">
                      {p.areaHectares} ha ({hectaresToFanegadas(p.areaHectares)} fg)
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] bg-[#FAF6EF] border border-[#E8E0D0]">
                      {p.fencingType === 'electric' ? (
                        <Zap className="w-3 h-3 text-[#C8602F]" />
                      ) : (
                        <Fence className="w-3 h-3 text-[#6B7A74]" />
                      )}
                      {FENCING_LABELS[p.fencingType || 'fixed']}
                    </span>
                    <span className="px-2 py-0.5 rounded-[8px] bg-[#FAF6EF] border border-[#E8E0D0] font-semibold tabular-nums">
                      Cap: {p.capacityAnimalUnits} UGG
                    </span>
                    {latestAforo && (
                      <span className="px-2 py-0.5 rounded-[8px] bg-[#EEF4E3] text-[#2F5D3A] font-semibold tabular-nums">
                        Aforo: {latestAforo.greenForageKgPerHa.toLocaleString('es-CO')} kg FV/ha
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right column: Selected pasture management */}
          {activePasture && (
            <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[20px] p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E8E0D0] pb-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display text-base font-bold text-[#173B33]">
                      {activePasture.name}
                    </h3>
                    {renderStatusBadge(activePasture)}
                  </div>
                  <p className="text-[11px] text-[#6B7A74] mt-1">
                    {activePasture.areaHectares} ha · {FENCING_LABELS[activePasture.fencingType || 'fixed']}
                    {activePasture.waterSources?.length ? ` · Agua: ${activePasture.waterSources.join(', ')}` : ''}
                    {activePasture.gpsCoordinates
                      ? ` · GPS ${activePasture.gpsCoordinates.latitude.toFixed(4)}, ${activePasture.gpsCoordinates.longitude.toFixed(4)}`
                      : ''}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => openEditModal(activePasture)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-[8px] border border-[#E8E0D0] text-[#173B33] hover:bg-[#FAF6EF] self-start"
                >
                  <Pencil className="w-3.5 h-3.5" /> Editar ficha
                </button>
              </div>

              {/* Forage breakdown pills */}
              {activePasture.forageSpecies && activePasture.forageSpecies.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activePasture.forageSpecies.map((f, idx) => (
                    <span
                      key={idx}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        f.group === 'leguminosa'
                          ? 'bg-[#EEF4E3] text-[#2F5D3A]'
                          : 'bg-[#FAF6EF] text-[#173B33] border border-[#E8E0D0]'
                      }`}
                    >
                      {f.name}: {f.percentage}%
                    </span>
                  ))}
                </div>
              )}

              {/* Sub-tabs */}
              <div className="flex flex-wrap gap-1.5 bg-[#FAF6EF] p-1 rounded-[12px] border border-[#E8E0D0]">
                {[
                  { id: 'rotations' as const, label: 'Rotaciones y Cerca Eléctrica' },
                  { id: 'aforos' as const, label: 'Aforos y Carga UGG' },
                  { id: 'labors' as const, label: 'Fertilización, Riego y Labores' },
                ].map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setDetailTab(t.id);
                      setErrorMsg(null);
                    }}
                    className={`px-3 py-1.5 rounded-[9px] text-xs font-semibold transition-colors ${
                      detailTab === t.id
                        ? 'bg-[#0F3D36] text-[#FFFDF9]'
                        : 'text-[#6B7A74] hover:text-[#173B33]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded-[10px] bg-[#FBE4DF] border border-[#F2C0B6] text-xs font-semibold text-[#9B3321]">
                  {errorMsg}
                </div>
              )}

              {/* Tab 1: Rotations */}
              {detailTab === 'rotations' && (
                <div className="space-y-4 text-xs">
                  {(() => {
                    const activeRot = (activePasture.rotations || []).find(r => !r.actualExitDate);
                    return activeRot ? (
                      <div className="p-3.5 rounded-[14px] bg-[#EEF4E3] border border-[#C5D9A3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <span className="text-[11px] font-bold uppercase text-[#2F5D3A]">
                            Pastoreo activo ahora
                          </span>
                          <p className="font-bold text-sm text-[#173B33]">
                            {activeRot.lotName} · {activeRot.animalCount} animales ({activeRot.herdUgg} UGG)
                          </p>
                          <p className="text-[11px] text-[#2F5D3A]">
                            Entrada: {activeRot.entryDate} · Salida planeada: {activeRot.plannedExitDate}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCloseActiveRotation(activeRot)}
                          className="px-3 py-2 rounded-[10px] bg-[#0F3D36] text-[#FFFDF9] font-bold text-xs shrink-0"
                        >
                          Registrar salida (pasar a descanso)
                        </button>
                      </div>
                    ) : null;
                  })()}

                  <form onSubmit={handleStartRotation} className="p-3.5 rounded-[14px] bg-[#FAF6EF] border border-[#E8E0D0] space-y-3">
                    <h4 className="font-bold text-[#173B33]">Programar o iniciar entrada de lote</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">Lote que ingresa</label>
                        <select
                          value={rotLotId}
                          onChange={e => setRotLotId(e.target.value)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                        >
                          <option value="">Hato general / Franja sin lote</option>
                          {lots.map(l => {
                            const count = animals.filter(a => a.status === 'active' && a.lotId === l.id).length;
                            return (
                              <option key={l.id} value={l.id}>
                                {l.name} ({count} cab.)
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">Modalidad de pastoreo</label>
                        <select
                          value={rotMode}
                          onChange={e => setRotMode(e.target.value as typeof rotMode)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                        >
                          <option value="cerca_electrica">Franja con cerca eléctrica</option>
                          <option value="rotacional_fijo">Rotacional potrero fijo</option>
                          <option value="alterno">Pastoreo alterno</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">Fecha entrada</label>
                        <input
                          type="date"
                          value={rotEntryDate}
                          onChange={e => setRotEntryDate(e.target.value)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                          required
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">Salida planeada</label>
                        <input
                          type="date"
                          value={rotExitDate}
                          onChange={e => setRotExitDate(e.target.value)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                          required
                        />
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={rotNotes}
                        onChange={e => setRotNotes(e.target.value)}
                        placeholder="Observación de franja, remanente o suplemento..."
                        className="flex-1 px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] font-bold shrink-0"
                      >
                        Iniciar ocupación
                      </button>
                    </div>
                  </form>

                  <div>
                    <h4 className="font-bold text-[#173B33] mb-2">Historial de rotaciones</h4>
                    {(activePasture.rotations || []).length === 0 ? (
                      <p className="text-[#6B7A74] italic">Sin rotaciones registradas todavía.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {[...(activePasture.rotations || [])].reverse().map(r => (
                          <div
                            key={r.id}
                            className="p-2.5 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] flex items-center justify-between gap-2"
                          >
                            <div>
                              <span className="font-bold text-[#173B33]">{r.lotName}</span>
                              <span className="text-[11px] text-[#6B7A74] block">
                                {r.entryDate} → {r.actualExitDate || `Planeado ${r.plannedExitDate}`}
                              </span>
                            </div>
                            <span className="text-[11px] font-semibold text-[#2F5D3A] tabular-nums">
                              {r.animalCount} cab. · {r.herdUgg} UGG
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 2: Aforos */}
              {detailTab === 'aforos' && (
                <div className="space-y-4 text-xs">
                  <form onSubmit={handleSaveAforo} className="p-3.5 rounded-[14px] bg-[#FAF6EF] border border-[#E8E0D0] space-y-3">
                    <h4 className="font-bold text-[#173B33]">Nuevo aforo de biomasa y cálculo UGG</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">Fecha aforo</label>
                        <input
                          type="date"
                          value={aforoDate}
                          onChange={e => setAforoDate(e.target.value)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">Método / Marco</label>
                        <select
                          value={aforoMethod}
                          onChange={e => setAforoMethod(e.target.value as typeof aforoMethod)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                        >
                          <option value="marco_025m2">Marco 0.25 m² (50×50 cm)</option>
                          <option value="marco_1m2">Marco 1 m² (1×1 m)</option>
                          <option value="visual">Estimación visual / plato</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">Días ocupación prev.</label>
                        <input
                          type="number"
                          min="1"
                          value={aforoOccupationDays}
                          onChange={e => setAforoOccupationDays(e.target.value)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="sm:col-span-1">
                        <label className="block font-semibold text-[#173B33] mb-1">
                          Pesos muestras (kg)
                        </label>
                        <input
                          type="text"
                          value={aforoSamplesText}
                          onChange={e => setAforoSamplesText(e.target.value)}
                          placeholder="Ej: 0.55, 0.62, 0.48"
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">% Materia Seca (MS)</label>
                        <input
                          type="number"
                          min="5"
                          max="90"
                          value={aforoDryMatter}
                          onChange={e => setAforoDryMatter(e.target.value)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">% Aprovechamiento</label>
                        <input
                          type="number"
                          min="10"
                          max="100"
                          value={aforoUtilization}
                          onChange={e => setAforoUtilization(e.target.value)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                        />
                      </div>
                    </div>

                    {/* Live Preview */}
                    <div className="p-2.5 rounded-[10px] bg-[#EEF4E3] text-[#173B33] flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="tabular-nums">
                        Promedio: {parsedAforoPreview.metrics.avgGreenForageKgPerM2} kg/m² ·{' '}
                        {parsedAforoPreview.metrics.greenForageKgPerHa.toLocaleString('es-CO')} kg FV/ha
                      </span>
                      <span className="tabular-nums text-[#2F5D3A] font-bold">
                        MS útil: {parsedAforoPreview.metrics.usableDryMatterKg.toLocaleString('es-CO')} kg · Capacidad:{' '}
                        {parsedAforoPreview.metrics.estimatedCapacityUgg} UGG
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={aforoNotes}
                        onChange={e => setAforoNotes(e.target.value)}
                        placeholder="Estado del pasto, altura promedio en cm..."
                        className="flex-1 px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-[10px] bg-[#0F3D36] hover:bg-[#173B33] text-[#FFFDF9] font-bold shrink-0"
                      >
                        Guardar aforo
                      </button>
                    </div>
                  </form>

                  <div>
                    <h4 className="font-bold text-[#173B33] mb-2">Historial de aforos</h4>
                    {(activePasture.aforos || []).length === 0 ? (
                      <p className="text-[#6B7A74] italic">No hay aforos registrados en este potrero.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {[...(activePasture.aforos || [])].reverse().map(a => (
                          <div
                            key={a.id}
                            className="p-2.5 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] flex items-center justify-between gap-2"
                          >
                            <div>
                              <span className="font-bold text-[#173B33]">{a.date}</span>
                              <span className="text-[11px] text-[#6B7A74] block">
                                {a.greenForageKgPerHa.toLocaleString('es-CO')} kg FV/ha · {a.dryMatterPct}% MS · {a.utilizationPct}% aprov.
                              </span>
                            </div>
                            <span className="font-bold text-[#2F5D3A] tabular-nums">
                              {a.estimatedCapacityUgg} UGG
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 3: Agronomic Labors */}
              {detailTab === 'labors' && (
                <div className="space-y-4 text-xs">
                  <form onSubmit={handleSaveLabor} className="p-3.5 rounded-[14px] bg-[#FAF6EF] border border-[#E8E0D0] space-y-3">
                    <h4 className="font-bold text-[#173B33]">Registrar labor agronómica o manejo de pradera</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">Fecha</label>
                        <input
                          type="date"
                          value={labDate}
                          onChange={e => setLabDate(e.target.value)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                          required
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">Tipo de intervención</label>
                        <select
                          value={labType}
                          onChange={e => setLabType(e.target.value as PastureAgronomicEventType)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                        >
                          <option value="fertilization">Fertilización / Enmienda</option>
                          <option value="weed_control">Control de malezas</option>
                          <option value="pest_control">Control de plagas (ej. chinche)</option>
                          <option value="irrigation">Riego y recurso hídrico</option>
                          <option value="cultural_labor">Labor cultural (maquinaria)</option>
                        </select>
                      </div>

                      {labType === 'cultural_labor' ? (
                        <div>
                          <label className="block font-semibold text-[#173B33] mb-1">Implemento / Labor</label>
                          <select
                            value={labSubType}
                            onChange={e => setLabSubType(e.target.value as PastureCulturalLaborSubType)}
                            className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                          >
                            {Object.entries(CULTURAL_SUBTYPE_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : labType === 'irrigation' ? (
                        <div>
                          <label className="block font-semibold text-[#173B33] mb-1">Fuente hídrica</label>
                          <input
                            type="text"
                            value={labWaterSource}
                            onChange={e => setLabWaterSource(e.target.value)}
                            placeholder="Ej: Reservorio / Motobomba"
                            className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block font-semibold text-[#173B33] mb-1">Producto / Insumo</label>
                          <input
                            type="text"
                            value={labProduct}
                            onChange={e => setLabProduct(e.target.value)}
                            placeholder="Ej: Urea / 17-6-18 / Glifosato"
                            className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                          />
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {labType === 'irrigation' ? (
                        <div>
                          <label className="block font-semibold text-[#173B33] mb-1">Horas de riego</label>
                          <input
                            type="number"
                            step="0.5"
                            value={labHours}
                            onChange={e => setLabHours(e.target.value)}
                            placeholder="Ej: 4"
                            className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block font-semibold text-[#173B33] mb-1">
                            {labType === 'cultural_labor' ? 'Especie / detalle siembra' : 'Dosis / ha'}
                          </label>
                          <input
                            type="text"
                            value={labType === 'cultural_labor' ? labProduct : labDose}
                            onChange={e =>
                              labType === 'cultural_labor' ? setLabProduct(e.target.value) : setLabDose(e.target.value)
                            }
                            placeholder={labType === 'cultural_labor' ? 'Ej: Raigrás Aubade 25 kg/ha' : 'Ej: 150 kg/ha'}
                            className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                          />
                        </div>
                      )}
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">
                          Costo estimado ({farm?.currency || 'COP'})
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={labCost}
                          onChange={e => setLabCost(e.target.value)}
                          placeholder="Opcional"
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">Notas</label>
                        <input
                          type="text"
                          value={labNotes}
                          onChange={e => setLabNotes(e.target.value)}
                          placeholder="Observaciones..."
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-[10px] bg-[#0F3D36] hover:bg-[#173B33] text-[#FFFDF9] font-bold"
                      >
                        Registrar labor en potrero
                      </button>
                    </div>
                  </form>

                  <div>
                    <h4 className="font-bold text-[#173B33] mb-2">Bitácora de labores y praderas</h4>
                    {(activePasture.agronomicEvents || []).length === 0 ? (
                      <p className="text-[#6B7A74] italic">No hay fertilizaciones, riegos ni labores registradas.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {[...(activePasture.agronomicEvents || [])].reverse().map(ev => (
                          <div
                            key={ev.id}
                            className="p-2.5 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] flex items-center justify-between gap-2"
                          >
                            <div>
                              <span className="font-bold text-[#173B33]">
                                {AGRONOMIC_TYPE_LABELS[ev.type]}
                                {ev.subType ? ` · ${CULTURAL_SUBTYPE_LABELS[ev.subType]}` : ''}
                              </span>
                              <span className="text-[11px] text-[#6B7A74] block">
                                {ev.date}
                                {ev.productOrSpecies ? ` · ${ev.productOrSpecies}` : ''}
                                {ev.dosePerHa ? ` (${ev.dosePerHa})` : ''}
                                {ev.waterSource ? ` · Fuente: ${ev.waterSource}` : ''}
                                {ev.irrigationHours ? ` (${ev.irrigationHours}h)` : ''}
                              </span>
                            </div>
                            {ev.cost ? (
                              <span className="font-bold text-[#C8602F] tabular-nums">
                                {`${farm?.currency || 'COP'} ${Math.round(ev.cost).toLocaleString('es-CO')}`}
                              </span>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      </>
      )}

      {/* Create / Edit Pasture Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FFFDF9] rounded-[20px] border border-[#E8E0D0] shadow-xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E8E0D0] pb-3">
              <h3 className="font-display text-base sm:text-lg font-bold text-[#173B33] flex items-center gap-2">
                <Sprout className="w-5 h-5 text-[#2F5D3A]" />
                <span>{editingPasture ? 'Editar potrero y pradera' : 'Registrar nuevo potrero'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1 rounded-lg text-[#6B7A74] hover:text-[#173B33]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-[10px] bg-[#FBE4DF] border border-[#F2C0B6] text-xs font-semibold text-[#9B3321]">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSavePasture} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Nombre del potrero *</label>
                  <input
                    type="text"
                    value={pName}
                    onChange={e => setPName(e.target.value)}
                    placeholder="Ej: Potrero 3 - El Sauce"
                    className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                    required
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-[#173B33]">Área *</label>
                    <select
                      value={pAreaUnit}
                      onChange={e => {
                        const next = e.target.value as 'ha' | 'fanegadas';
                        const ha = convertAreaToHectares(Number(pAreaValue) || 0, pAreaUnit);
                        setPAreaUnit(next);
                        setPAreaValue(
                          next === 'fanegadas' ? String(hectaresToFanegadas(ha)) : String(Number(ha.toFixed(2)))
                        );
                      }}
                      className="px-1.5 py-0.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[6px] text-[10px] font-semibold"
                    >
                      <option value="ha">Hectáreas (ha)</option>
                      <option value="fanegadas">Fanegadas (0.64 ha)</option>
                    </select>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.05"
                    value={pAreaValue}
                    onChange={e => setPAreaValue(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Tipo de cerca</label>
                  <select
                    value={pFencing}
                    onChange={e => setPFencing(e.target.value as typeof pFencing)}
                    className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                  >
                    <option value="electric">Cerca eléctrica / franja</option>
                    <option value="fixed">Cerca fija</option>
                    <option value="mixed">Mixta</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Descanso meta (días)</label>
                  <input
                    type="number"
                    min="5"
                    max="180"
                    value={pTargetRest}
                    onChange={e => setPTargetRest(e.target.value)}
                    className="w-full px-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#173B33] mb-1">Fuentes de agua</label>
                  <div className="relative">
                    <Droplets className="w-3.5 h-3.5 text-[#6B7A74] absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={pWaterSources}
                      onChange={e => setPWaterSources(e.target.value)}
                      placeholder="Bebedero, quebrada..."
                      className="w-full pl-8 pr-2.5 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px]"
                    />
                  </div>
                </div>
              </div>

              {/* Forages editor */}
              <div className="p-3 rounded-[14px] bg-[#FAF6EF] border border-[#E8E0D0] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#173B33]">Forrajes (Gramíneas y Leguminosas)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPForages(prev => [
                        ...prev,
                        { name: 'Raigrás perenne / anual', group: 'graminea', percentage: 10 },
                      ])
                    }
                    className="px-2 py-1 rounded-[8px] bg-[#FFFDF9] border border-[#E8E0D0] font-semibold text-[#0F3D36]"
                  >
                    + Especie
                  </button>
                </div>

                {pForages.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={item.name}
                      onChange={e => {
                        const found = CUNDIBOYACENSE_FORAGES.find(f => f.name === e.target.value);
                        setPForages(prev =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, name: e.target.value, group: found?.group || row.group }
                              : row
                          )
                        );
                      }}
                      className="col-span-6 px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                    >
                      {CUNDIBOYACENSE_FORAGES.map(opt => (
                        <option key={opt.name} value={opt.name}>
                          {opt.name}
                        </option>
                      ))}
                      {!CUNDIBOYACENSE_FORAGES.some(o => o.name === item.name) && (
                        <option value={item.name}>{item.name}</option>
                      )}
                    </select>
                    <select
                      value={item.group}
                      onChange={e =>
                        setPForages(prev =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, group: e.target.value as 'graminea' | 'leguminosa' | 'otra' } : row
                          )
                        )
                      }
                      className="col-span-3 px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                    >
                      <option value="graminea">Gramínea</option>
                      <option value="leguminosa">Leguminosa</option>
                      <option value="otra">Otra</option>
                    </select>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={item.percentage}
                      onChange={e =>
                        setPForages(prev =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, percentage: Number(e.target.value) || 0 } : row
                          )
                        )
                      }
                      className="col-span-2 px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setPForages(prev => prev.filter((_, i) => i !== idx))}
                      disabled={pForages.length <= 1}
                      className="col-span-1 text-[#9B3321] disabled:opacity-30 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* GPS & Cartographic Polygon */}
              <div className="p-3 rounded-[14px] bg-[#FAF6EF] border border-[#E8E0D0] space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold text-[#173B33] flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#2F5D3A]" />
                    Georreferenciación y delimitación del potrero
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCapturePastureGps(false)}
                      disabled={gpsBusy}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-[8px] bg-[#FFFDF9] border border-[#E8E0D0] font-semibold text-[#0F3D36]"
                    >
                      {gpsBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Navigation className="w-3 h-3" />}
                      GPS centro
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCapturePastureGps(true)}
                      disabled={gpsBusy}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-[8px] bg-[#FFFDF9] border border-[#E8E0D0] font-semibold text-[#0F3D36]"
                    >
                      + Vértice GPS
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.000001"
                    value={pGpsLat}
                    onChange={e => setPGpsLat(e.target.value)}
                    placeholder="Latitud centro"
                    className="px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.000001"
                    value={pGpsLng}
                    onChange={e => setPGpsLng(e.target.value)}
                    placeholder="Longitud centro"
                    className="px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                  />
                </div>

                <div className="grid grid-cols-12 gap-2">
                  <input
                    type="number"
                    step="0.000001"
                    value={vertexLat}
                    onChange={e => setVertexLat(e.target.value)}
                    placeholder="Lat vértice"
                    className="col-span-5 px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.000001"
                    value={vertexLng}
                    onChange={e => setVertexLng(e.target.value)}
                    placeholder="Lon vértice"
                    className="col-span-5 px-2 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px] tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualVertex}
                    className="col-span-2 px-2 py-1.5 rounded-[8px] bg-[#0F3D36] text-[#FFFDF9] font-semibold"
                  >
                    + Pt
                  </button>
                </div>

                {pPolygonPoints.length > 0 && (
                  <div className="space-y-2 text-[11px] bg-[#FFFDF9] p-2.5 rounded-[10px] border border-[#E8E0D0]">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span>
                        {pPolygonPoints.length} vértices{' '}
                        {pPolygonPoints.length >= 3 ? `· Área polígono: ${geodesicAreaHa} ha` : '(mín. 3 para área)'}
                      </span>
                      <div className="flex items-center gap-2">
                        {geodesicAreaHa > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPAreaValue(
                                pAreaUnit === 'fanegadas'
                                  ? String(hectaresToFanegadas(geodesicAreaHa))
                                  : String(geodesicAreaHa)
                              );
                            }}
                            className="px-2 py-0.5 rounded bg-[#EEF4E3] text-[#2F5D3A] font-bold"
                          >
                            Aplicar área calculada
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPPolygonPoints([])}
                          className="text-[#9B3321] font-semibold"
                        >
                          Limpiar
                        </button>
                      </div>
                    </div>
                    {pPolygonPoints.length >= 3 && (() => {
                      const lats = pPolygonPoints.map(p => p.latitude);
                      const lngs = pPolygonPoints.map(p => p.longitude);
                      const minLat = Math.min(...lats);
                      const maxLat = Math.max(...lats);
                      const minLng = Math.min(...lngs);
                      const maxLng = Math.max(...lngs);
                      const spanLat = Math.max(0.00001, maxLat - minLat);
                      const spanLng = Math.max(0.00001, maxLng - minLng);
                      const svgPts = pPolygonPoints
                        .map(p => {
                          const x = 10 + ((p.longitude - minLng) / spanLng) * 180;
                          const y = 70 - ((p.latitude - minLat) / spanLat) * 60;
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ');
                      return (
                        <svg viewBox="0 0 200 80" className="w-full h-20 rounded-[8px] bg-[#FAF6EF] border border-[#E8E0D0]">
                          <polygon points={svgPts} fill="#C5D9A3" fillOpacity="0.55" stroke="#0F3D36" strokeWidth="2" />
                        </svg>
                      );
                    })()}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E8E0D0]">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-[10px] border border-[#E8E0D0] text-[#6B7A74] font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] font-bold"
                >
                  {editingPasture ? 'Guardar cambios' : 'Crear potrero'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
