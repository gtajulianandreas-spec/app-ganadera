import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Tag,
  Scale,
  Milk,
  GitBranch,
  HeartPulse,
  Camera,
  Upload,
  Pencil,
  Check,
  CheckCircle2,
  Plus,
  Trash2,
  Paperclip,
  Clock,
  QrCode
} from 'lucide-react';
import { buildAnimalQrSvg } from '../../services/hardwareAdapterService';
import { isNativePlatform } from '../../services/apiConfig';
import { captureNativePhotoDataUrl } from '../../services/nativeCamera';
import { saveOrShareBlob } from '../../services/nativeFileShare';
import {
  dataUrlToBlob,
  escapeHtml,
  isSafeAttachmentMime,
  isSafeDataUrl,
} from '../../utils/sanitize';
import type {
  Animal,
  AnimalAttachmentRef,
  AnimalOriginType,
  BreedComposition,
  ConceptionMethod,
  ExitReasonCategory,
  Farm,
  LactationStatus,
  Lot,
  ReproductiveStatus,
} from '../../types/animal';
import type { MilkingRecord, WeightRecord, HealthRecord } from '../../types/production';
import type { ReproductionEvent } from '../../types/reproduction';
import type { FinancialRecord } from '../../types/finance';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import {
  buildPedigreeTree,
  validateBreedComposition,
  wouldCreateGenealogyCycle,
  type PedigreeNode,
} from '../../services/genealogyService';
import { ReproductionEngine } from '../../services/reproductionEngine';
import { StageTransitionEngine } from '../../services/stageTransitionEngine';
import { VisualSearchService } from '../../services/visualSearchService';
import { resolveAnimalPhoto } from '../../services/samplePhotos';
import { syncEngine } from '../../sync/engine';
import { generateId } from '../../utils/id';

interface AnimalDetailModalProps {
  animal: Animal;
  animals?: Animal[];
  lot?: Lot;
  lots?: Lot[];
  farms?: Farm[];
  financials?: FinancialRecord[];
  onClose: () => void;
  onRefresh?: () => void;
}

const REPRO_LABELS: Record<ReproductiveStatus, string> = {
  preservicio: 'Preservicio',
  servida_por_confirmar: 'Servida (por confirmar)',
  prenada_confirmada: 'Preñada confirmada',
  vacia_abierta: 'Vacía / Abierta',
  no_aplica: 'No aplica',
};

const LACT_LABELS: Record<LactationStatus, string> = {
  lactante_hato: 'En ordeño (Hato)',
  seca_horra: 'Seca / Horra',
  preparto: 'Preparto',
  no_aplica: 'No aplica',
};

const STATUS_LABELS: Record<Animal['status'], string> = {
  active: 'Activo',
  sold: 'Vendido',
  deceased: 'Fallecido',
  transferred: 'Trasladado',
  quarantined: 'En cuarentena',
};

const MAX_LOCAL_ATTACHMENT_BYTES = 3 * 1024 * 1024;

export const AnimalDetailModal: React.FC<AnimalDetailModalProps> = ({
  animal,
  animals = [],
  lot,
  lots = [],
  farms = [],
  financials = [],
  onClose,
  onRefresh
}) => {
  const [currentAnimal, setCurrentAnimal] = useState<Animal>(animal);
  const [activeTab, setActiveTab] = useState<
    'overview' | 'timeline' | 'milk' | 'weights' | 'reproduction' | 'health'
  >('overview');
  const [currentPhoto, setCurrentPhoto] = useState<string | undefined>(() =>
    resolveAnimalPhoto(animal.photoUrl, animal.breedComposition)
  );
  const [milkRecords, setMilkRecords] = useState<MilkingRecord[]>([]);
  const [weightRecords, setWeightRecords] = useState<WeightRecord[]>([]);
  const [reproEvents, setReproEvents] = useState<ReproductionEvent[]>([]);
  const [healthRecords, setHealthRecords] = useState<HealthRecord[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);

  // Edit Profile State
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editName, setEditName] = useState(animal.name || '');
  const [editEarTag, setEditEarTag] = useState(animal.earTagCode);
  const [editRfid, setEditRfid] = useState(animal.electronicId || '');
  const [editTattoo, setEditTattoo] = useState(animal.tattooCode || '');
  const [editBrand, setEditBrand] = useState(animal.brandMark || '');
  const [editBreeds, setEditBreeds] = useState<BreedComposition[]>(
    animal.breedComposition?.length > 0
      ? animal.breedComposition
      : [{ breedId: 'custom', breedName: 'Holstein', percentage: 100 }]
  );
  const [editGender, setEditGender] = useState<Animal['gender']>(animal.gender);
  const [editBirthDate, setEditBirthDate] = useState(animal.birthDate);
  const [editBirthEstimated, setEditBirthEstimated] = useState(Boolean(animal.birthDateEstimated));
  const [editStage, setEditStage] = useState<Animal['currentStage']>(animal.currentStage);
  const [editPurpose, setEditPurpose] = useState<Animal['purpose']>(animal.purpose);
  const [editReproStatus, setEditReproStatus] = useState<ReproductiveStatus>(
    animal.reproductiveStatus || (animal.gender === 'female' ? 'vacia_abierta' : 'no_aplica')
  );
  const [editLactStatus, setEditLactStatus] = useState<LactationStatus>(
    animal.lactationStatus || (animal.gender === 'female' ? 'lactante_hato' : 'no_aplica')
  );
  const [editOriginType, setEditOriginType] = useState<AnimalOriginType>(animal.originType || 'farm_born');
  const [editOriginSource, setEditOriginSource] = useState(animal.originSource || '');
  const [editAcquisitionCost, setEditAcquisitionCost] = useState(
    animal.acquisitionCost !== undefined ? String(animal.acquisitionCost) : ''
  );
  const [editMotherId, setEditMotherId] = useState(animal.motherId || '');
  const [editFatherId, setEditFatherId] = useState(animal.fatherId || '');
  const [editMotherExt, setEditMotherExt] = useState(animal.motherExternalName || '');
  const [editFatherExt, setEditFatherExt] = useState(animal.fatherExternalName || '');
  const [editConceptionMethod, setEditConceptionMethod] = useState<ConceptionMethod>(
    animal.conceptionMethod || 'artificial_insemination'
  );
  const [editTargetWeight, setEditTargetWeight] = useState(
    animal.targetSaleWeightKg !== undefined ? String(animal.targetSaleWeightKg) : ''
  );
  const [editLotId, setEditLotId] = useState(animal.lotId || '');
  const [editFarmId, setEditFarmId] = useState(animal.farmId);
  const [editStatus, setEditStatus] = useState<Animal['status']>(animal.status);
  const [editExitDate, setEditExitDate] = useState(
    animal.exitDate || new Date().toISOString().split('T')[0]
  );
  const [editExitReasonCategory, setEditExitReasonCategory] = useState<ExitReasonCategory>(
    animal.exitReasonCategory || 'venta_comercial'
  );
  const [editExitReasonDetail, setEditExitReasonDetail] = useState(animal.exitReasonDetail || '');
  const [editExitDestination, setEditExitDestination] = useState(animal.exitDestination || '');
  const [editNotes, setEditNotes] = useState(animal.notes || '');

  // Quick Reproductive Check State
  const [showReproCheckForm, setShowReproCheckForm] = useState(false);
  const [checkDate, setCheckDate] = useState(new Date().toISOString().split('T')[0]);
  const [checkMethod, setCheckMethod] = useState<'Palpación rectal' | 'Ecografía' | 'Prueba sanguínea'>('Palpación rectal');
  const [checkResult, setCheckResult] = useState<'pregnant' | 'open' | 'doubtful'>('pregnant');
  const [checkGestationDays, setCheckGestationDays] = useState('60');
  const [checkNotes, setCheckNotes] = useState('');

  useEffect(() => {
    setCurrentAnimal(animal);
    setCurrentPhoto(resolveAnimalPhoto(animal.photoUrl, animal.breedComposition));
    setEditName(animal.name || '');
    setEditEarTag(animal.earTagCode);
    setEditRfid(animal.electronicId || '');
    setEditTattoo(animal.tattooCode || '');
    setEditBrand(animal.brandMark || '');
    setEditBreeds(
      animal.breedComposition?.length > 0
        ? animal.breedComposition
        : [{ breedId: 'custom', breedName: 'Holstein', percentage: 100 }]
    );
    setEditGender(animal.gender);
    setEditBirthDate(animal.birthDate);
    setEditBirthEstimated(Boolean(animal.birthDateEstimated));
    setEditStage(animal.currentStage);
    setEditPurpose(animal.purpose);
    setEditReproStatus(
      animal.reproductiveStatus || (animal.gender === 'female' ? 'vacia_abierta' : 'no_aplica')
    );
    setEditLactStatus(
      animal.lactationStatus || (animal.gender === 'female' ? 'lactante_hato' : 'no_aplica')
    );
    setEditOriginType(animal.originType || 'farm_born');
    setEditOriginSource(animal.originSource || '');
    setEditAcquisitionCost(
      animal.acquisitionCost !== undefined ? String(animal.acquisitionCost) : ''
    );
    setEditMotherId(animal.motherId || '');
    setEditFatherId(animal.fatherId || '');
    setEditMotherExt(animal.motherExternalName || '');
    setEditFatherExt(animal.fatherExternalName || '');
    setEditConceptionMethod(animal.conceptionMethod || 'artificial_insemination');
    setEditTargetWeight(
      animal.targetSaleWeightKg !== undefined ? String(animal.targetSaleWeightKg) : ''
    );
    setEditLotId(animal.lotId || '');
    setEditFarmId(animal.farmId);
    setEditStatus(animal.status);
    setEditExitDate(animal.exitDate || new Date().toISOString().split('T')[0]);
    setEditExitReasonCategory(animal.exitReasonCategory || 'venta_comercial');
    setEditExitReasonDetail(animal.exitReasonDetail || '');
    setEditExitDestination(animal.exitDestination || '');
    setEditNotes(animal.notes || '');
  }, [animal]);

  const breedCheck = validateBreedComposition(editBreeds);
  const allAnimalsWithCurrent = useMemo(() => {
    const map = new Map(animals.map((a) => [a.id, a]));
    map.set(currentAnimal.id, currentAnimal);
    return Array.from(map.values());
  }, [animals, currentAnimal]);

  const pedigreeTree = useMemo(
    () => buildPedigreeTree(currentAnimal.id, allAnimalsWithCurrent, 3),
    [currentAnimal.id, allAnimalsWithCurrent]
  );

  const ageInfo = useMemo(
    () =>
      currentAnimal.birthDate
        ? StageTransitionEngine.calculateAge(currentAnimal.birthDate)
        : null,
    [currentAnimal.birthDate]
  );

  const animalCurrency =
    farms.find((f) => f.id === currentAnimal.farmId)?.currency || 'COP';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editEarTag.trim()) {
      setEditError('La chapeta oficial es obligatoria.');
      return;
    }
    if (!breedCheck.valid) {
      setEditError(breedCheck.error || 'La composición racial debe sumar 100%.');
      return;
    }
    if (wouldCreateGenealogyCycle(currentAnimal.id, editMotherId, allAnimalsWithCurrent)) {
      setEditError('La madre seleccionada genera una relación genealógica circular.');
      return;
    }
    if (wouldCreateGenealogyCycle(currentAnimal.id, editFatherId, allAnimalsWithCurrent)) {
      setEditError('El padre seleccionado genera una relación genealógica circular.');
      return;
    }

    const todayIso = new Date().toISOString().split('T')[0];
    let nextStageHistory = currentAnimal.stageHistory ? [...currentAnimal.stageHistory] : [];
    if (editStage !== currentAnimal.currentStage) {
      nextStageHistory.push({
        stage: editStage,
        date: todayIso,
        notes: 'Actualización manual de etapa',
      });
    }

    let nextLocationHistory = currentAnimal.locationHistory
      ? [...currentAnimal.locationHistory]
      : [];
    if (editFarmId !== currentAnimal.farmId || editLotId !== (currentAnimal.lotId || '')) {
      nextLocationHistory = nextLocationHistory.map((item, idx) =>
        idx === nextLocationHistory.length - 1 && !item.exitDate
          ? { ...item, exitDate: todayIso }
          : item
      );
      nextLocationHistory.push({
        farmId: editFarmId,
        lotId: editLotId || undefined,
        entryDate: todayIso,
        reason: editFarmId !== currentAnimal.farmId ? 'Movilización entre fincas' : 'Cambio de lote',
      });
    }

    const isExitStatus = editStatus === 'sold' || editStatus === 'deceased' || editStatus === 'transferred';

    const updatedAnimal: Animal = {
      ...currentAnimal,
      earTagCode: editEarTag.trim().toUpperCase(),
      name: editName.trim() || undefined,
      electronicId: editRfid.trim() || undefined,
      tattooCode: editTattoo.trim() || undefined,
      brandMark: editBrand.trim() || undefined,
      breedComposition: editBreeds.map((b) => ({
        breedId: b.breedId || b.breedName.toLowerCase().replace(/\s+/g, '_'),
        breedName: b.breedName.trim(),
        percentage: Number(b.percentage),
      })),
      gender: editGender,
      birthDate: editBirthDate,
      birthDateEstimated: editBirthEstimated,
      currentStage: editStage,
      purpose: editPurpose,
      reproductiveStatus: editGender === 'female' ? editReproStatus : 'no_aplica',
      lactationStatus: editGender === 'female' ? editLactStatus : 'no_aplica',
      originType: editOriginType,
      originSource: editOriginSource.trim() || undefined,
      acquisitionCost: editAcquisitionCost ? Number(editAcquisitionCost) : undefined,
      motherId: editMotherId || undefined,
      fatherId: editFatherId || undefined,
      motherExternalName: !editMotherId && editMotherExt.trim() ? editMotherExt.trim() : undefined,
      fatherExternalName: !editFatherId && editFatherExt.trim() ? editFatherExt.trim() : undefined,
      conceptionMethod: editConceptionMethod,
      targetSaleWeightKg: editTargetWeight ? Number(editTargetWeight) : undefined,
      lotId: editLotId || undefined,
      farmId: editFarmId,
      status: editStatus,
      stageHistory: nextStageHistory.length > 0 ? nextStageHistory : undefined,
      locationHistory: nextLocationHistory.length > 0 ? nextLocationHistory : undefined,
      exitDate: isExitStatus ? editExitDate : undefined,
      exitReasonCategory: isExitStatus ? editExitReasonCategory : undefined,
      exitReasonDetail: isExitStatus ? editExitReasonDetail.trim() || undefined : undefined,
      exitDestination: isExitStatus ? editExitDestination.trim() || undefined : undefined,
      notes: editNotes.trim() || undefined,
      updatedAt: Date.now(),
      version: (currentAnimal.version || 1) + 1,
    };

    await saveEntityWithOutbox(db.animals, 'animal', 'update', updatedAnimal);
    setCurrentAnimal(updatedAnimal);
    setEditError(null);
    setIsEditingProfile(false);
    if (onRefresh) onRefresh();
  };

  const handleAddAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_LOCAL_ATTACHMENT_BYTES) {
      setEditError('El adjunto supera el límite local de 3 MB.');
      return;
    }
    if (!isSafeAttachmentMime(file.type)) {
      setEditError('Solo se permiten imágenes JPG, PNG, WEBP, GIF o documentos PDF (no SVG ni HTML).');
      return;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Error leyendo archivo'));
      reader.readAsDataURL(file);
    });

    const attId = generateId('att');
    const localMediaId = `attachment:${currentAnimal.id}:${attId}`;
    await db.localMedia.put({
      id: localMediaId,
      farmId: currentAnimal.farmId,
      entityType: 'animal_attachment',
      entityId: currentAnimal.id,
      dataUrl,
      byteLength: file.size,
      updatedAt: Date.now(),
    });

    const newRef: AnimalAttachmentRef = {
      id: attId,
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      addedAt: Date.now(),
      localMediaId,
    };

    const updatedAnimal: Animal = {
      ...currentAnimal,
      attachments: [...(currentAnimal.attachments || []), newRef],
      updatedAt: Date.now(),
      version: (currentAnimal.version || 1) + 1,
    };
    await saveEntityWithOutbox(db.animals, 'animal', 'update', updatedAnimal);
    setCurrentAnimal(updatedAnimal);
    if (attachmentInputRef.current) attachmentInputRef.current.value = '';
  };

  const handleOpenAttachment = async (ref: AnimalAttachmentRef) => {
    const media = await db.localMedia.get(ref.localMediaId);
    if (!media?.dataUrl) {
      setEditError('Este adjunto fue guardado localmente en el dispositivo origen.');
      return;
    }
    if (!isSafeDataUrl(media.dataUrl)) {
      setEditError('El tipo de archivo adjunto no es seguro para previsualizar.');
      return;
    }
    const blob = dataUrlToBlob(media.dataUrl);
    if (!blob) {
      setEditError('No se pudo abrir el archivo adjunto.');
      return;
    }
    await saveOrShareBlob(blob, ref.name || 'adjunto', {
      title: ref.name || 'Adjunto',
      openInPopupOnWeb: true,
    });
  };

  const handleRemoveAttachment = async (ref: AnimalAttachmentRef) => {
    await db.localMedia.delete(ref.localMediaId);
    const updatedAnimal: Animal = {
      ...currentAnimal,
      attachments: (currentAnimal.attachments || []).filter((a) => a.id !== ref.id),
      updatedAt: Date.now(),
      version: (currentAnimal.version || 1) + 1,
    };
    await saveEntityWithOutbox(db.animals, 'animal', 'update', updatedAnimal);
    setCurrentAnimal(updatedAnimal);
  };

  const handleSaveQuickReproCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    let projectedCalvingDate: string | undefined;
    let mandatoryDryOffDate: string | undefined;

    if (checkResult === 'pregnant') {
      const days = Math.max(0, parseInt(checkGestationDays, 10) || 0);
      const conception = new Date(checkDate);
      conception.setDate(conception.getDate() - days);
      const animalFarm = farms.find((f) => f.id === currentAnimal.farmId);
      const dates = ReproductionEngine.calculateDates(
        conception.toISOString().split('T')[0],
        currentAnimal.species || 'bovine',
        currentAnimal.breedComposition,
        animalFarm?.gestationDaysDefault ?? ReproductionEngine.DEFAULT_BOVINE_GESTATION_DAYS
      );
      projectedCalvingDate = dates.projectedCalvingDate;
      mandatoryDryOffDate = dates.mandatoryDryOffDate;
    }

    const newEvent: ReproductionEvent = {
      id: generateId('rep'),
      farmId: currentAnimal.farmId,
      animalId: currentAnimal.id,
      eventType: 'pregnancy_check',
      date: checkDate,
      pregnancyResult: checkResult,
      projectedCalvingDate,
      mandatoryDryOffDate,
      notes: `${checkMethod}${checkResult === 'pregnant' ? ` · ~${checkGestationDays} días` : ''}${checkNotes.trim() ? ` · ${checkNotes.trim()}` : ''}`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    await saveEntityWithOutbox(db.reproductionEvents, 'reproduction', 'create', newEvent);
    const updatedRepro = await db.reproductionEvents.where('animalId').equals(currentAnimal.id).reverse().toArray();
    setReproEvents(updatedRepro);
    setCheckNotes('');
    setShowReproCheckForm(false);
    if (onRefresh) onRefresh();
  };

  const persistAnimalPhoto = async (compressed: string) => {
    const photoFeatures = await VisualSearchService.extractFeatures(compressed);
    const now = Date.now();
    const nextVersion = (currentAnimal.version || 1) + 1;
    await saveEntityWithOutbox(db.animals, 'animal', 'update', {
      ...currentAnimal,
      photoUrl: compressed,
      photoFeatures,
      updatedAt: now,
      version: nextVersion
    });
    setCurrentPhoto(compressed);
    if (onRefresh) onRefresh();
  };

  const handleUpdatePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const compressed = await VisualSearchService.compressImage(file);
      await persistAnimalPhoto(compressed);
    } catch (err) {
      console.error('Error updating animal photo:', err);
    }
  };

  const handlePickPhoto = async () => {
    if (isNativePlatform()) {
      const dataUrl = await captureNativePhotoDataUrl();
      if (dataUrl) {
        try {
          await persistAnimalPhoto(dataUrl);
        } catch (err) {
          console.error('Error updating animal photo:', err);
        }
      }
      return;
    }
    fileInputRef.current?.click();
  };

  useEffect(() => {
    setCurrentPhoto(animal.photoUrl);
  }, [animal.photoUrl]);

  useEffect(() => {
    async function loadAnimalData() {
      const [m, w, r, h] = await Promise.all([
        db.milkingRecords.where('animalId').equals(animal.id).reverse().toArray(),
        db.weightRecords.where('animalId').equals(animal.id).reverse().toArray(),
        db.reproductionEvents.where('animalId').equals(animal.id).reverse().toArray(),
        db.healthRecords.where('animalId').equals(animal.id).reverse().toArray()
      ]);
      setMilkRecords(m);
      setWeightRecords(w);
      setReproEvents(r);
      setHealthRecords(h);
    }
    loadAnimalData();
  }, [animal.id]);

  // Calculations
  const totalLiters = milkRecords.reduce((sum, r) => sum + r.liters, 0);
  const avgMilk = milkRecords.length > 0 ? (totalLiters / milkRecords.length).toFixed(1) : '0';
  const latestWeight = weightRecords[0]?.weightKg || animal.currentWeightKg || '—';
  const latestAdg = weightRecords[0]?.averageDailyGainKg?.toFixed(2) || '—';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Ficha de ${animal.name || animal.earTagCode}`}
        className="bg-[#FFFDF9] rounded-[20px] max-w-3xl w-full shadow-2xl border border-[#E8E0D0] overflow-hidden flex flex-col max-h-[90vh]"
      >
        
        {/* Header Bar */}
        <div className="px-6 py-4 bg-[#0F3D36] text-[#FFFDF9] flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="relative group">
              <div className="w-14 h-14 rounded-full bg-[#F8F2DC]/15 flex items-center justify-center text-xl font-bold border border-[#F8F2DC]/25 overflow-hidden shrink-0 shadow-sm">
                {currentPhoto ? (
                  <img src={currentPhoto} alt={animal.earTagCode} className="w-full h-full object-cover" />
                ) : (
                  <Tag className="w-6 h-6 text-[#F8F2DC]" />
                )}
              </div>
              <button
                type="button"
                onClick={() => void handlePickPhoto()}
                className="absolute -bottom-1 -right-1 p-1 bg-[#FFFDF9] text-[#173B33] rounded-full shadow-md hover:bg-[#FAF6EF] transition-transform scale-90 hover:scale-100"
                title="Actualizar fotografía"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="font-display text-xl font-bold tracking-tight">
                  {currentAnimal.name || `Animal ${currentAnimal.earTagCode}`}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-[#C5D9A3]/25 text-[#F8F2DC]">
                  {currentAnimal.earTagCode}
                </span>
              </div>
              <p className="text-xs text-[#B8CEC4] mt-0.5">
                {currentAnimal.breedComposition.map(b => `${b.percentage}% ${b.breedName}`).join(' × ') || 'Mestizo'} • {currentAnimal.species.toUpperCase()}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => {
                const svg = buildAnimalQrSvg(currentAnimal.earTagCode);
                const farmLabel = escapeHtml(farms.find(f => f.id === currentAnimal.farmId)?.name || 'MUUMORIA');
                const safeTag = escapeHtml(currentAnimal.earTagCode);
                const safeName = escapeHtml(currentAnimal.name || '');
                const safeBreed = escapeHtml(currentAnimal.breedComposition.map(b => `${b.percentage}% ${b.breedName}`).join(' × ') || 'Mestizo');
                const safeBirth = escapeHtml(currentAnimal.birthDate);
                const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"/><title>Tarjeta QR ${safeTag}</title><style>body{font-family:system-ui,sans-serif;background:#FAF6EF;padding:24px;color:#173B33}.card{max-width:340px;margin:0 auto;background:#FFFDF9;border:2px solid #0F3D36;border-radius:18px;padding:20px;text-align:center}.qr{width:170px;height:170px;margin:10px auto}.tag{font-size:26px;font-weight:900;letter-spacing:1px}</style></head><body><div class="card"><div style="font-size:11px;font-weight:700;color:#2F5D3A;text-transform:uppercase">${farmLabel}</div><div class="tag">${safeTag}</div><div>${safeName}</div><div class="qr">${svg}</div><div style="font-size:12px">${safeBreed} · Nac: ${safeBirth}</div></div></body></html>`;
                const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
                const fileName = `QR_${currentAnimal.earTagCode.replace(/[^a-zA-Z0-9_-]/g, '_')}.html`;
                void saveOrShareBlob(blob, fileName, {
                  title: `Tarjeta QR ${currentAnimal.earTagCode}`,
                  openInPopupOnWeb: true,
                  popupFeatures: 'noopener,noreferrer,width=440,height=520',
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F8F2DC]/15 hover:bg-[#F8F2DC]/25 text-[#F8F2DC] text-xs font-semibold transition-colors"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Tarjeta QR</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('overview');
                setIsEditingProfile(prev => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F8F2DC]/15 hover:bg-[#F8F2DC]/25 text-[#F8F2DC] text-xs font-semibold transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{isEditingProfile ? 'Cancelar' : 'Editar perfil'}</span>
            </button>

            <button 
              onClick={onClose}
              aria-label="Cerrar ficha"
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Quick Stat Pill Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-[#E8E0D0] bg-[#FAF6EF] p-3.5 text-center text-xs gap-2">
          <div>
            <span className="text-[#6B7A74] block text-[10px] uppercase tracking-wider font-semibold">Peso Actual</span>
            <span className="font-bold text-[#173B33] text-sm tabular-nums">{latestWeight} kg</span>
          </div>
          <div>
            <span className="text-[#6B7A74] block text-[10px] uppercase tracking-wider font-semibold">Promedio Leche</span>
            <span className="font-bold text-[#2F5D3A] text-sm tabular-nums">{avgMilk} L/ordeño</span>
          </div>
          <div>
            <span className="text-[#6B7A74] block text-[10px] uppercase tracking-wider font-semibold">Ganancia GDP</span>
            <span className="font-bold text-[#C8602F] text-sm tabular-nums">{latestAdg} kg/día</span>
          </div>
          <div>
            <span className="text-[#6B7A74] block text-[10px] uppercase tracking-wider font-semibold">Lote Asignado</span>
            <span className="font-semibold text-[#173B33] text-xs truncate block">{lot?.name || 'Sin lote'}</span>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[#E8E0D0] px-6 space-x-5 text-xs font-semibold uppercase tracking-wider text-[#6B7A74] overflow-x-auto bg-[#FFFDF9]">
          {[
            { id: 'overview', label: 'Ficha General', icon: Tag },
            { id: 'timeline', label: 'Historia Integral', icon: Clock },
            { id: 'milk', label: `Lechería (${milkRecords.length})`, icon: Milk },
            { id: 'weights', label: `Pesajes (${weightRecords.length})`, icon: Scale },
            { id: 'reproduction', label: `Reproducción (${reproEvents.length})`, icon: GitBranch },
            { id: 'health', label: `Sanidad (${healthRecords.length})`, icon: HeartPulse }
          ].map(t => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as any)}
                className={`py-3.5 flex items-center space-x-1.5 border-b-2 transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-[#C8602F] text-[#173B33] font-bold'
                    : 'border-transparent hover:text-[#173B33]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Content Body */}
        <div className="p-6 flex-1 overflow-y-auto space-y-4">
          
          {/* 1. OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              {/* Photo & Visual Profile Card */}
              <div className="bg-gray-50 p-4 rounded-2xl border border-gray-200 flex flex-col sm:flex-row items-center gap-4">
                <div className="w-28 h-28 rounded-xl overflow-hidden border border-gray-300 bg-white shadow-xs shrink-0">
                  {currentPhoto ? (
                    <img src={currentPhoto} alt={animal.earTagCode} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 font-bold text-xs">
                      <Camera className="w-6 h-6 mb-1 text-gray-300" />
                      <span>Sin Foto</span>
                    </div>
                  )}
                </div>
                <div className="flex-1 space-y-1.5 text-center sm:text-left">
                  <span className="font-bold text-xs text-gray-900 block">Fotografía y Perfil Visual del Animal</span>
                  <p className="text-[11px] text-gray-500">
                    Utilizada por el motor de búsqueda visual para identificar el animal automáticamente en brete o potrero mediante cámara.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handlePickPhoto()}
                    className="inline-flex items-center px-3 py-1.5 rounded-lg bg-white border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-100 shadow-2xs transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 mr-1.5 text-gray-500" />
                    {currentPhoto ? 'Cambiar Fotografía' : 'Subir Fotografía'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleUpdatePhoto}
                    className="hidden"
                  />
                </div>
              </div>

              {isEditingProfile ? (
                <form onSubmit={handleSaveProfile} className="bg-[#FAF6EF] p-4 rounded-2xl border border-[#E8E0D0] space-y-3 text-xs">
                  <div className="flex items-center justify-between border-b border-[#E8E0D0] pb-2">
                    <span className="font-bold text-[#173B33] text-sm">Editar perfil del animal</span>
                  </div>

                  {editError && (
                    <div className="p-2.5 rounded-xl bg-[#FBE4DF] text-[#9B3321] font-semibold">
                      {editError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Chapeta oficial *</label>
                      <input
                        type="text"
                        value={editEarTag}
                        onChange={e => setEditEarTag(e.target.value)}
                        className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] font-mono font-semibold text-[#173B33]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Nombre</label>
                      <input
                        type="text"
                        value={editName}
                        onChange={e => setEditName(e.target.value)}
                        className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Chip RFID / NFC</label>
                      <input
                        type="text"
                        value={editRfid}
                        onChange={e => setEditRfid(e.target.value)}
                        className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] font-mono text-[#173B33]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Tatuaje</label>
                      <input
                        type="text"
                        value={editTattoo}
                        onChange={e => setEditTattoo(e.target.value)}
                        className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] font-mono text-[#173B33]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Hierro / Marca</label>
                      <input
                        type="text"
                        value={editBrand}
                        onChange={e => setEditBrand(e.target.value)}
                        className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] font-mono text-[#173B33]"
                      />
                    </div>
                  </div>

                  {/* Multi-breed composition editor */}
                  <div className="p-3 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[12px] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#173B33]">Composición racial (suma 100%)</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                          breedCheck.valid ? 'bg-[#EEF4E3] text-[#2F5D3A]' : 'bg-[#FBE4DF] text-[#9B3321]'
                        }`}
                      >
                        {editBreeds.reduce((s, b) => s + (Number(b.percentage) || 0), 0)}%
                      </span>
                    </div>
                    {editBreeds.map((b, idx) => (
                      <div key={b.breedId + idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={b.breedName}
                          onChange={e =>
                            setEditBreeds(prev =>
                              prev.map((item, i) => (i === idx ? { ...item, breedName: e.target.value } : item))
                            )
                          }
                          placeholder="Raza..."
                          className="flex-1 px-2.5 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px]"
                        />
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={b.percentage}
                          onChange={e =>
                            setEditBreeds(prev =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, percentage: Number(e.target.value) } : item
                              )
                            )
                          }
                          className="w-16 px-2 py-1.5 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[8px] font-bold text-right tabular-nums"
                        />
                        <span className="text-[#6B7A74]">%</span>
                        {editBreeds.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setEditBreeds(prev => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-[#9B3321]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setEditBreeds(prev => [
                          ...prev,
                          { breedId: `b_${Date.now()}`, breedName: '', percentage: 50 },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F3D36]"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Agregar raza</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Sexo</label>
                      <select
                        value={editGender}
                        onChange={e => setEditGender(e.target.value as any)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                      >
                        <option value="female">Hembra</option>
                        <option value="male">Macho</option>
                        <option value="castrated">Castrado / Novillo</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Etapa</label>
                      <select
                        value={editStage}
                        onChange={e => setEditStage(e.target.value as any)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                      >
                        <option value="calf">Ternero / Cría</option>
                        <option value="weaned">Levante / Destete</option>
                        <option value="juvenile">Novilla / Novillo de ceba</option>
                        <option value="adult">Adulto (Vaca / Toro)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Propósito</label>
                      <select
                        value={editPurpose}
                        onChange={e => setEditPurpose(e.target.value as any)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                      >
                        <option value="milk">Leche</option>
                        <option value="beef">Carne</option>
                        <option value="dual_purpose">Doble propósito</option>
                        <option value="breeding">Cría / Reproductor</option>
                      </select>
                    </div>
                  </div>

                  {editGender === 'female' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">
                          Estado reproductivo independiente
                        </label>
                        <select
                          value={editReproStatus}
                          onChange={e => setEditReproStatus(e.target.value as ReproductiveStatus)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                        >
                          <option value="preservicio">Novilla preservicio</option>
                          <option value="servida_por_confirmar">Servida (por confirmar)</option>
                          <option value="prenada_confirmada">Preñada confirmada</option>
                          <option value="vacia_abierta">Vacía / Abierta</option>
                          <option value="no_aplica">No aplica</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-[#173B33] mb-1">
                          Estado de lactancia / hato
                        </label>
                        <select
                          value={editLactStatus}
                          onChange={e => setEditLactStatus(e.target.value as LactationStatus)}
                          className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                        >
                          <option value="lactante_hato">Parida en ordeño (Hato)</option>
                          <option value="seca_horra">Seca / Horra</option>
                          <option value="preparto">Preparto</option>
                          <option value="no_aplica">No aplica</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-[#173B33]">Fecha nacimiento</label>
                        <label className="inline-flex items-center gap-1 text-[10px] text-[#6B7A74]">
                          <input
                            type="checkbox"
                            checked={editBirthEstimated}
                            onChange={e => setEditBirthEstimated(e.target.checked)}
                          />
                          <span>Estimada</span>
                        </label>
                      </div>
                      <input
                        type="date"
                        value={editBirthDate}
                        onChange={e => setEditBirthDate(e.target.value)}
                        className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Lote asignado</label>
                      <select
                        value={editLotId}
                        onChange={e => setEditLotId(e.target.value)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                      >
                        <option value="">Sin lote</option>
                        {lots.map(l => (
                          <option key={l.id} value={l.id}>{l.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Estado inventario</label>
                      <select
                        value={editStatus}
                        onChange={e => setEditStatus(e.target.value as any)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                      >
                        <option value="active">Activo en predio</option>
                        <option value="quarantined">En cuarentena</option>
                        <option value="sold">Vendido (baja)</option>
                        <option value="deceased">Fallecido (mortalidad)</option>
                        <option value="transferred">Trasladado a otro predio</option>
                      </select>
                    </div>
                  </div>

                  {(editStatus === 'sold' || editStatus === 'deceased' || editStatus === 'transferred') && (
                    <div className="p-3 bg-[#FBE4DF]/60 border border-[#F2C0B6] rounded-[12px] grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-semibold text-[#9B3321] mb-1">Fecha de baja / salida</label>
                        <input
                          type="date"
                          value={editExitDate}
                          onChange={e => setEditExitDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#9B3321] mb-1">Causa</label>
                        <select
                          value={editExitReasonCategory}
                          onChange={e => setEditExitReasonCategory(e.target.value as ExitReasonCategory)}
                          className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                        >
                          <option value="venta_comercial">Venta comercial</option>
                          <option value="sanitaria">Sanitaria / enfermedad</option>
                          <option value="reproductiva">Descarte reproductivo</option>
                          <option value="productiva">Descarte productivo</option>
                          <option value="desconocida">Causa desconocida</option>
                          <option value="otra">Otra causa</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-[#9B3321] mb-1">Destino / Detalle</label>
                        <input
                          type="text"
                          value={editExitDestination}
                          onChange={e => setEditExitDestination(e.target.value)}
                          placeholder="Comprador / necropsia / finca..."
                          className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                        />
                      </div>
                    </div>
                  )}

                  {/* Genealogy, Origin & Target Sale Weight */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Madre</label>
                      <select
                        value={editMotherId}
                        onChange={e => setEditMotherId(e.target.value)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      >
                        <option value="">Madre externa / desconocida</option>
                        {allAnimalsWithCurrent
                          .filter(a => a.id !== currentAnimal.id && a.gender === 'female')
                          .map(m => (
                            <option key={m.id} value={m.id}>{m.earTagCode} {m.name ? `· ${m.name}` : ''}</option>
                          ))}
                      </select>
                      {!editMotherId && (
                        <input
                          type="text"
                          value={editMotherExt}
                          onChange={e => setEditMotherExt(e.target.value)}
                          placeholder="Nombre madre externa"
                          className="mt-1 w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Padre / Toro</label>
                      <select
                        value={editFatherId}
                        onChange={e => setEditFatherId(e.target.value)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      >
                        <option value="">Toro / pajilla externa</option>
                        {allAnimalsWithCurrent
                          .filter(a => a.id !== currentAnimal.id && a.gender === 'male')
                          .map(p => (
                            <option key={p.id} value={p.id}>{p.earTagCode} {p.name ? `· ${p.name}` : ''}</option>
                          ))}
                      </select>
                      {!editFatherId && (
                        <input
                          type="text"
                          value={editFatherExt}
                          onChange={e => setEditFatherExt(e.target.value)}
                          placeholder="Nombre toro / pajilla"
                          className="mt-1 w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Peso objetivo venta (kg)</label>
                      <input
                        type="number"
                        step="1"
                        value={editTargetWeight}
                        onChange={e => setEditTargetWeight(e.target.value)}
                        placeholder="ej. 480"
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Concepción</label>
                      <select
                        value={editConceptionMethod}
                        onChange={e => setEditConceptionMethod(e.target.value as ConceptionMethod)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      >
                        <option value="artificial_insemination">Inseminación artificial</option>
                        <option value="embryo_transfer">Transferencia de embriones (T.E.)</option>
                        <option value="natural_service">Monta natural</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Procedencia</label>
                      <select
                        value={editOriginType}
                        onChange={e => setEditOriginType(e.target.value as AnimalOriginType)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      >
                        <option value="farm_born">Nacido en finca</option>
                        <option value="purchased">Compra / Externo</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">
                        Costo compra / Origen ({animalCurrency})
                      </label>
                      <input
                        type="number"
                        value={editAcquisitionCost}
                        onChange={e => setEditAcquisitionCost(e.target.value)}
                        placeholder={editOriginType === 'purchased' ? 'Valor compra' : '0'}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      />
                    </div>
                  </div>

                  {farms.length > 0 && (
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Hacienda</label>
                      <select
                        value={editFarmId}
                        onChange={e => setEditFarmId(e.target.value)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                      >
                        {farms.map(f => (
                          <option key={f.id} value={f.id}>{f.name}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-[#173B33] mb-1">Notas de campo</label>
                    <textarea
                      rows={2}
                      value={editNotes}
                      onChange={e => setEditNotes(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingProfile(false)}
                      className="px-3.5 py-2 rounded-[10px] border border-[#E8E0D0] text-[#6B7A74] font-semibold hover:bg-[#FFFDF9]"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] font-semibold"
                    >
                      <Check className="w-4 h-4" />
                      Guardar perfil
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-[11px] block font-medium">Chapeta · Tatuaje · Hierro</span>
                      <span className="text-sm font-bold text-[#173B33] block">{currentAnimal.earTagCode}</span>
                      {(currentAnimal.tattooCode || currentAnimal.brandMark) && (
                        <span className="text-[11px] text-[#6B7A74] font-mono">
                          {currentAnimal.tattooCode ? `Tat: ${currentAnimal.tattooCode}` : ''}{' '}
                          {currentAnimal.brandMark ? `· Hierro: ${currentAnimal.brandMark}` : ''}
                        </span>
                      )}
                    </div>
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-[11px] block font-medium">Chip RFID / NFC</span>
                      <span className="text-sm font-mono font-medium text-[#173B33] truncate block">
                        {currentAnimal.electronicId || 'No asignado'}
                      </span>
                    </div>
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-[11px] block font-medium">
                        Nacimiento {currentAnimal.birthDateEstimated ? '(Estimado)' : '(Exacto)'}
                      </span>
                      <span className="text-sm font-semibold text-[#173B33] block">
                        {currentAnimal.birthDate}
                      </span>
                      {ageInfo && (
                        <span className="text-[11px] text-[#6B7A74]">{ageInfo.months} meses</span>
                      )}
                    </div>
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-[11px] block font-medium">Sexo y Etapa Vital</span>
                      <span className="text-sm font-semibold text-[#173B33]">
                        {currentAnimal.gender === 'female' ? 'Hembra' : currentAnimal.gender === 'male' ? 'Macho' : 'Castrado'} •{' '}
                        {StageTransitionEngine.getStageLabel(currentAnimal.currentStage, currentAnimal.gender)}
                      </span>
                    </div>
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-[11px] block font-medium">Estados Independientes</span>
                      <div className="flex flex-wrap gap-1 mt-1">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#DDEBC8] text-[#2F5D3A]">
                          {STATUS_LABELS[currentAnimal.status]}
                        </span>
                        {currentAnimal.gender === 'female' && currentAnimal.reproductiveStatus && currentAnimal.reproductiveStatus !== 'no_aplica' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                            {REPRO_LABELS[currentAnimal.reproductiveStatus]}
                          </span>
                        )}
                        {currentAnimal.gender === 'female' && currentAnimal.lactationStatus && currentAnimal.lactationStatus !== 'no_aplica' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-900">
                            {LACT_LABELS[currentAnimal.lactationStatus]}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-[11px] block font-medium">Procedencia y Valor</span>
                      <span className="text-sm font-semibold text-[#173B33] block">
                        {currentAnimal.originType === 'purchased' ? 'Compra externa' : 'Nacido en finca'}
                      </span>
                      {(currentAnimal.originSource || currentAnimal.acquisitionCost) && (
                        <span className="text-[11px] text-[#6B7A74]">
                          {currentAnimal.originSource || ''}
                          {currentAnimal.acquisitionCost
                            ? ` · ${animalCurrency} ${currentAnimal.acquisitionCost.toLocaleString('es-CO')}`
                            : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 3-Generation Pedigree Card */}
                  <div className="p-4 bg-[#FAF6EF] rounded-2xl border border-[#E8E0D0] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#173B33] flex items-center gap-1.5">
                        <GitBranch className="w-4 h-4 text-[#2F5D3A]" />
                        Genealogía (hasta 3 generaciones)
                      </span>
                      <span className="text-[11px] text-[#6B7A74]">
                        Concepción:{' '}
                        {currentAnimal.conceptionMethod === 'embryo_transfer'
                          ? 'Transferencia de Embriones (T.E.)'
                          : currentAnimal.conceptionMethod === 'natural_service'
                          ? 'Monta natural'
                          : 'Inseminación artificial'}
                      </span>
                    </div>

                    {!pedigreeTree.mother && !pedigreeTree.father ? (
                      <p className="text-xs text-[#6B7A74]">
                        Sin madre ni padre vinculados todavía. Usa &quot;Editar perfil&quot; para registrar genealogía.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        {(['mother', 'father'] as const).map((side) => {
                          const node: PedigreeNode | undefined = pedigreeTree[side];
                          return (
                            <div key={side} className="p-3 rounded-xl bg-[#FFFDF9] border border-[#E8E0D0] space-y-1">
                              <span className="text-[10px] font-bold uppercase text-[#6B7A74]">
                                {side === 'mother' ? 'Línea Materna (Madre)' : 'Línea Paterna (Padre / Toro)'}
                              </span>
                              <p className="font-bold text-[#173B33]">
                                {node ? node.displayName : 'No registrada'}
                              </p>
                              {node?.breedSummary && (
                                <p className="text-[11px] text-[#6B7A74]">{node.breedSummary}</p>
                              )}
                              {node?.parents && (
                                <div className="pt-1.5 mt-1.5 border-t border-[#E8E0D0] text-[11px] text-[#6B7A74] space-y-0.5">
                                  {node.parents.mother && (
                                    <div>
                                      Abuela: <strong>{node.parents.mother.displayName}</strong>
                                      {node.parents.mother.parents?.mother &&
                                        ` · Bisabuela: ${node.parents.mother.parents.mother.displayName}`}
                                    </div>
                                  )}
                                  {node.parents.father && (
                                    <div>
                                      Abuelo: <strong>{node.parents.father.displayName}</strong>
                                      {node.parents.father.parents?.father &&
                                        ` · Bisabuelo: ${node.parents.father.parents.father.displayName}`}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Local Device Attachments (Documents / Extra Photos) */}
                  <div className="p-4 bg-[#FAF6EF] rounded-2xl border border-[#E8E0D0] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#173B33] flex items-center gap-1.5">
                        <Paperclip className="w-4 h-4 text-[#C8602F]" />
                        Certificados y Adjuntos Locales ({currentAnimal.attachments?.length || 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => attachmentInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-[8px] bg-[#FFFDF9] border border-[#E8E0D0] text-[11px] font-semibold text-[#173B33] hover:bg-[#EEF4E3]"
                      >
                        + Adjuntar foto / PDF
                      </button>
                      <input
                        ref={attachmentInputRef}
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={handleAddAttachment}
                        className="hidden"
                      />
                    </div>
                    {currentAnimal.attachments && currentAnimal.attachments.length > 0 ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {currentAnimal.attachments.map((att) => (
                          <div
                            key={att.id}
                            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[10px] bg-[#FFFDF9] border border-[#E8E0D0] text-[11px]"
                          >
                            <button
                              type="button"
                              onClick={() => void handleOpenAttachment(att)}
                              className="font-semibold text-[#0F3D36] hover:underline truncate max-w-[160px]"
                            >
                              {att.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemoveAttachment(att)}
                              className="text-[#9B3321]"
                              title="Retirar adjunto"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#6B7A74]">
                        Los certificados ICA, registros genealógicos y fotos extra se guardan en el dispositivo para mantener ligera la nube.
                      </p>
                    )}
                  </div>

                  {currentAnimal.notes && (
                    <div className="p-4 bg-[#FAF6EF] rounded-2xl border border-[#E8E0D0] text-xs text-[#173B33]">
                      <span className="font-bold block mb-1">Notas de Campo:</span>
                      {currentAnimal.notes}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* 1B. UNIFIED CHRONOLOGICAL TIMELINE (TASK-017) */}
          {activeTab === 'timeline' && (() => {
            const linkedFin = financials.filter((f) => f.linkedAnimalId === currentAnimal.id);
            const timelineItems: Array<{
              key: string;
              date: string;
              module: string;
              title: string;
              detail: string;
              colorClass: string;
            }> = [
              ...milkRecords.map((m) => ({
                key: `m_${m.id}`,
                date: m.date,
                module: 'Lechería',
                title: `Ordeño ${m.shift}: ${m.liters.toFixed(1)} L`,
                detail: m.discardedLiters ? `Descartados: ${m.discardedLiters} L` : m.milkerName || 'Ordeño registrado',
                colorClass: 'bg-blue-100 text-blue-800',
              })),
              ...weightRecords.map((w) => ({
                key: `w_${w.id}`,
                date: w.date,
                module: 'Pesaje',
                title: `${w.weightKg} kg (${w.milestone || 'periódico'})`,
                detail: w.averageDailyGainKg ? `GDP: ${w.averageDailyGainKg} kg/d` : 'Registro de báscula',
                colorClass: 'bg-emerald-100 text-emerald-800',
              })),
              ...reproEvents.map((r) => ({
                key: `r_${r.id}`,
                date: r.date,
                module: 'Reproducción',
                title: r.eventType.replace('_', ' '),
                detail: r.notes || r.sireId || r.pregnancyResult || 'Evento reproductivo',
                colorClass: 'bg-amber-100 text-amber-800',
              })),
              ...healthRecords.map((h) => ({
                key: `h_${h.id}`,
                date: h.date,
                module: 'Sanidad',
                title: `${h.treatmentName} (${h.type})`,
                detail: h.diagnosis || h.veterinarianName || 'Atención veterinaria',
                colorClass: 'bg-rose-100 text-rose-800',
              })),
              ...(currentAnimal.locationHistory || []).map((loc, idx) => ({
                key: `loc_${idx}_${loc.entryDate}`,
                date: loc.entryDate,
                module: 'Movimiento',
                title: loc.reason || 'Asignación de predio / lote',
                detail: `Finca ${farms.find((f) => f.id === loc.farmId)?.name || loc.farmId}${
                  loc.lotId ? ` · Lote ${lots.find((l) => l.id === loc.lotId)?.name || loc.lotId}` : ''
                }`,
                colorClass: 'bg-stone-200 text-stone-800',
              })),
              ...linkedFin.map((f) => ({
                key: `fin_${f.id}`,
                date: f.date,
                module: 'Finanzas',
                title: `${f.type === 'income' ? '+' : '-'}${animalCurrency} ${f.amount.toLocaleString('es-CO')}`,
                detail: f.description,
                colorClass: 'bg-purple-100 text-purple-800',
              })),
            ].sort((a, b) => b.date.localeCompare(a.date));

            return timelineItems.length === 0 ? (
              <p className="text-center py-8 text-[#6B7A74] text-xs font-medium">
                Aún no hay eventos registrados en la historia de este animal.
              </p>
            ) : (
              <div className="space-y-2">
                {timelineItems.map((item) => (
                  <div
                    key={item.key}
                    className="p-3 bg-[#FAF6EF] rounded-xl border border-[#E8E0D0] flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${item.colorClass}`}>
                          {item.module}
                        </span>
                        <span className="font-bold text-[#173B33] capitalize">{item.title}</span>
                      </div>
                      <p className="text-[11px] text-[#6B7A74] mt-0.5 truncate">{item.detail}</p>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[#6B7A74] shrink-0">
                      {item.date}
                    </span>
                  </div>
                ))}
              </div>
            );
          })()}

          {/* 2. MILK RECORDS */}
          {activeTab === 'milk' && (
            <div className="space-y-3">
              {milkRecords.length === 0 ? (
                <p className="text-center py-8 text-gray-400 text-xs font-medium">
                  No hay registros de ordeño para este animal.
                </p>
              ) : (
                <div className="border border-gray-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 border-b border-gray-200 font-semibold text-gray-600">
                      <tr>
                        <th className="py-2.5 px-3">Fecha</th>
                        <th className="py-2.5 px-3">Turno</th>
                        <th className="py-2.5 px-3 text-right">Litros</th>
                        <th className="py-2.5 px-3 text-right">Grasa %</th>
                        <th className="py-2.5 px-3 text-right">Consumo Ternero</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {milkRecords.map(r => (
                        <tr key={r.id} className="hover:bg-gray-50">
                          <td className="py-2 px-3 font-medium text-gray-900">{r.date}</td>
                          <td className="py-2 px-3"><span className="px-1.5 py-0.5 bg-gray-100 rounded text-[10px] font-bold">{r.shift}</span></td>
                          <td className="py-2 px-3 text-right font-bold text-blue-600">{r.liters.toFixed(1)} L</td>
                          <td className="py-2 px-3 text-right text-gray-600">{r.fatPercentage ? `${r.fatPercentage}%` : '—'}</td>
                          <td className="py-2 px-3 text-right text-gray-500">{r.calfConsumptionLiters ? `${r.calfConsumptionLiters} L` : '0 L'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 3. WEIGHTS */}
          {activeTab === 'weights' && (
            <div className="space-y-3">
              {weightRecords.length === 0 ? (
                <p className="text-center py-8 text-gray-400 text-xs font-medium">
                  No hay registros de pesaje para este animal.
                </p>
              ) : (
                <div className="border border-gray-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 border-b border-gray-200 font-semibold text-gray-600">
                      <tr>
                        <th className="py-2.5 px-3">Fecha</th>
                        <th className="py-2.5 px-3 text-right">Peso (Kg)</th>
                        <th className="py-2.5 px-3 text-right">Ganancia GDP (Kg/día)</th>
                        <th className="py-2.5 px-3">Origen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {weightRecords.map(w => (
                        <tr key={w.id} className="hover:bg-gray-50">
                          <td className="py-2 px-3 font-medium text-gray-900">{w.date}</td>
                          <td className="py-2 px-3 text-right font-bold text-gray-800">{w.weightKg} kg</td>
                          <td className="py-2 px-3 text-right font-bold text-emerald-600">{w.averageDailyGainKg ? `+${w.averageDailyGainKg} kg/d` : '—'}</td>
                          <td className="py-2 px-3 text-gray-500 capitalize">{w.source === 'bluetooth_scale' ? 'Báscula Bluetooth' : 'Manual'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 4. REPRODUCTION */}
          {activeTab === 'reproduction' && (
            <div className="space-y-3">
              {currentAnimal.gender === 'female' && (
                <div className="flex items-center justify-between bg-[#FAF6EF] p-3 rounded-2xl border border-[#E8E0D0]">
                  <span className="text-xs font-semibold text-[#173B33]">
                    Chequeo reproductivo individual
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowReproCheckForm(prev => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] text-xs font-semibold transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{showReproCheckForm ? 'Cerrar' : 'Registrar chequeo'}</span>
                  </button>
                </div>
              )}

              {showReproCheckForm && (
                <form onSubmit={handleSaveQuickReproCheck} className="bg-[#FAF6EF] p-4 rounded-2xl border border-[#E8E0D0] space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Fecha</label>
                      <input
                        type="date"
                        value={checkDate}
                        onChange={e => setCheckDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Método</label>
                      <select
                        value={checkMethod}
                        onChange={e => setCheckMethod(e.target.value as any)}
                        className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      >
                        <option value="Palpación rectal">Palpación rectal</option>
                        <option value="Ecografía">Ecografía</option>
                        <option value="Prueba sanguínea">Prueba sanguínea</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Resultado</label>
                      <select
                        value={checkResult}
                        onChange={e => setCheckResult(e.target.value as any)}
                        className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] font-semibold"
                      >
                        <option value="pregnant">Preñada</option>
                        <option value="open">Vacía (Abierta)</option>
                        <option value="doubtful">Dudosa / Por confirmar</option>
                      </select>
                    </div>
                  </div>
                  {checkResult === 'pregnant' && (
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Días de gestación estimados</label>
                      <input
                        type="number"
                        min="1"
                        max="310"
                        value={checkGestationDays}
                        onChange={e => setCheckGestationDays(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block font-semibold text-[#173B33] mb-1">Notas clínicas</label>
                    <input
                      type="text"
                      value={checkNotes}
                      onChange={e => setCheckNotes(e.target.value)}
                      placeholder="Observaciones..."
                      className="w-full px-2.5 py-1.5 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-[10px] bg-[#0F3D36] text-[#FFFDF9] font-semibold"
                    >
                      Guardar chequeo
                    </button>
                  </div>
                </form>
              )}

              {reproEvents.length === 0 ? (
                <p className="text-center py-8 text-gray-400 text-xs font-medium">
                  No hay eventos reproductivos registrados.
                </p>
              ) : (
                <div className="space-y-2">
                  {reproEvents.map(r => (
                    <div key={r.id} className="p-3.5 bg-gray-50 rounded-2xl border border-gray-100 flex items-start justify-between text-xs">
                      <div>
                        <div className="font-bold text-gray-900 capitalize flex items-center space-x-1.5">
                          <GitBranch className="w-3.5 h-3.5 text-ranch-600" />
                          <span>{r.eventType.replace('_', ' ')}</span>
                          {r.pregnancyResult && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                              {r.pregnancyResult.toUpperCase()}
                            </span>
                          )}
                        </div>
                        <p className="text-gray-500 mt-1">
                          Fecha: <span className="font-semibold text-gray-700">{r.date}</span>
                          {r.sireId && ` • Toro/Pajilla: ${r.sireId}`}
                          {r.technicianName && ` • Inseminador: ${r.technicianName}`}
                        </p>
                        {r.notes && <p className="text-gray-600 mt-1 italic text-[11px]">{r.notes}</p>}
                      </div>

                      {r.projectedCalvingDate && (
                        <div className="text-right">
                          <span className="text-[10px] uppercase font-bold text-gray-400 block">Parto Estimado</span>
                          <span className="font-bold text-ranch-700">{r.projectedCalvingDate}</span>
                          {r.mandatoryDryOffDate && (
                            <div className="text-[10px] text-amber-700 font-semibold mt-0.5">
                              Secar: {r.mandatoryDryOffDate}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. HEALTH */}
          {activeTab === 'health' && (
            <div className="space-y-3">
              {healthRecords.length === 0 ? (
                <p className="text-center py-8 text-gray-400 text-xs font-medium">
                  No hay tratamientos veterinarios registrados.
                </p>
              ) : (
                <div className="space-y-2">
                  {healthRecords.map(h => (
                    <div key={h.id} className="p-3.5 bg-gray-50 rounded-2xl border border-gray-100 text-xs flex items-start justify-between">
                      <div>
                        <div className="font-bold text-gray-900 capitalize flex items-center space-x-1.5">
                          <HeartPulse className="w-3.5 h-3.5 text-red-500" />
                          <span>{h.treatmentName}</span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-gray-200 text-gray-700">
                            {h.type}
                          </span>
                        </div>
                        <p className="text-gray-500 mt-1">
                          Fecha: {h.date} • Dosis: {h.doseMl ? `${h.doseMl} ml` : 'N/A'} • Vía: {h.administrationRoute || 'N/A'}
                        </p>
                        {h.veterinarianName && <p className="text-gray-500">Vet: {h.veterinarianName}</p>}
                      </div>

                      {h.safeMilkDate && (
                        <div className="text-right">
                          <span className="text-[10px] uppercase font-bold text-amber-600 block">Retiro Leche Hasta</span>
                          <span className="font-bold text-amber-800">{h.safeMilkDate}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-gray-50 border-t border-gray-100 flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold rounded-xl bg-gray-200 hover:bg-gray-300 text-gray-800 transition-colors"
          >
            Cerrar Ficha
          </button>
        </div>

      </div>
    </div>
  );
};
