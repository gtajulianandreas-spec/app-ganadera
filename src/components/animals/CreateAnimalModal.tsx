import React, { useState, useRef, useEffect } from 'react';
import { X, Tag, Save, Radio, Camera, Upload, Trash2, MapPin, Loader2, Plus } from 'lucide-react';
import type {
  Animal,
  AnimalOriginType,
  AnimalPurpose,
  BreedComposition,
  ConceptionMethod,
  Farm,
  Gender,
  LactationStatus,
  LifeStage,
  Lot,
  ReproductiveStatus,
  Species,
} from '../../types/animal';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { validateBreedComposition } from '../../services/genealogyService';
import { VisualSearchService } from '../../services/visualSearchService';
import { isNativePlatform } from '../../services/apiConfig';
import { captureNativePhotoDataUrl } from '../../services/nativeCamera';
import { getDefaultBreedPhoto, COMMON_CATTLE_BREEDS, samplePhotos } from '../../services/samplePhotos';
import { GpsService, type GpsCoordinateResult } from '../../services/gpsService';
import { StageTransitionEngine } from '../../services/stageTransitionEngine';
import { generateId } from '../../utils/id';
import { formatSaveError } from '../../utils/saveError';
import { useToast } from '../../context/ToastContext';

interface CreateAnimalModalProps {
  lots: Lot[];
  farms: Farm[];
  animals?: Animal[];
  currentFarmId?: string;
  onClose: () => void;
  onCreated: (animal: Animal) => void;
  onOpenScanner?: (onScanned: (code: string) => void) => void;
}

export const CreateAnimalModal: React.FC<CreateAnimalModalProps> = ({
  lots,
  farms,
  animals = [],
  currentFarmId,
  onClose,
  onCreated,
  onOpenScanner
}) => {
  const [earTagCode, setEarTagCode] = useState('');
  const [electronicId, setElectronicId] = useState('');
  const [tattooCode, setTattooCode] = useState('');
  const [brandMark, setBrandMark] = useState('');
  const [otherIdentifiers, setOtherIdentifiers] = useState('');
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [species, setSpecies] = useState<Species>('bovine');
  const [gender, setGender] = useState<Gender>('female');
  const [currentStage, setCurrentStage] = useState<LifeStage>('adult');
  const [purpose, setPurpose] = useState<AnimalPurpose>('milk');
  const [birthDate, setBirthDate] = useState(new Date().toISOString().split('T')[0]);
  const [birthDateEstimated, setBirthDateEstimated] = useState(false);
  const [weightKg, setWeightKg] = useState<string>('450');
  const [breeds, setBreeds] = useState<BreedComposition[]>([
    { breedId: 'primary', breedName: 'Holstein', percentage: 100 },
  ]);
  const [originType, setOriginType] = useState<AnimalOriginType>('farm_born');
  const [originSource, setOriginSource] = useState('');
  const [acquisitionDate, setAcquisitionDate] = useState(new Date().toISOString().split('T')[0]);
  const [acquisitionCost, setAcquisitionCost] = useState('');
  const [conceptionMethod, setConceptionMethod] = useState<ConceptionMethod>('artificial_insemination');
  const [motherId, setMotherId] = useState('');
  const [fatherId, setFatherId] = useState('');
  const [motherExternalName, setMotherExternalName] = useState('');
  const [fatherExternalName, setFatherExternalName] = useState('');
  const [reproductiveStatus, setReproductiveStatus] = useState<ReproductiveStatus>('vacia_abierta');
  const [lactationStatus, setLactationStatus] = useState<LactationStatus>('lactante_hato');
  const [selectedFarmId, setSelectedFarmId] = useState<string>(
    currentFarmId && currentFarmId !== 'all' ? currentFarmId : farms[0]?.id || 'farm-1'
  );
  const [lotId, setLotId] = useState<string>(lots[0]?.id || '');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);

  useEffect(() => {
    const validFarm =
      currentFarmId && currentFarmId !== 'all' ? currentFarmId : farms[0]?.id || 'farm-1';
    if (!selectedFarmId || !farms.some(f => f.id === selectedFarmId)) {
      setSelectedFarmId(validFarm);
    }
  }, [currentFarmId, farms, selectedFarmId]);

  useEffect(() => {
    const farmLots = lots.filter(l => !l.farmId || l.farmId === selectedFarmId);
    if (lotId && !farmLots.some(l => l.id === lotId)) {
      setLotId(farmLots[0]?.id || '');
    } else if (!lotId && farmLots.length > 0) {
      setLotId(farmLots[0].id);
    }
  }, [lots, selectedFarmId, lotId]);
  const [gpsLocation, setGpsLocation] = useState<GpsCoordinateResult | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedFarmCurrency = farms.find((f) => f.id === selectedFarmId)?.currency || 'COP';
  const breedValidation = validateBreedComposition(breeds);
  const femaleCandidates = animals.filter((a) => a.gender === 'female');
  const maleCandidates = animals.filter((a) => a.gender === 'male');

  const updateBreedRow = (idx: number, patch: Partial<BreedComposition>) => {
    setBreeds((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)));
  };

  const addBreedRow = () => {
    const used = breeds.reduce((sum, b) => sum + (b.percentage || 0), 0);
    const remaining = Math.max(0, Number((100 - used).toFixed(1)));
    setBreeds((prev) => [
      ...prev,
      { breedId: `b_${Date.now()}`, breedName: '', percentage: remaining || 50 },
    ]);
  };

  const removeBreedRow = (idx: number) => {
    setBreeds((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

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

  const handleBirthDateChange = (val: string) => {
    setBirthDate(val);
    try {
      const { months } = StageTransitionEngine.calculateAge(val);
      const targetFarm = farms.find(f => f.id === selectedFarmId);
      const rec = StageTransitionEngine.getRecommendedStage(months, targetFarm?.stageConfig);
      setCurrentStage(rec);
    } catch (e) {
      // ignore
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const compressed = await VisualSearchService.compressImage(file);
      setPhotoUrl(compressed);
    } catch (err) {
      console.error('Error compressing image:', err);
    }
  };

  const handlePickPhoto = async () => {
    if (isNativePlatform()) {
      const dataUrl = await captureNativePhotoDataUrl();
      if (dataUrl) setPhotoUrl(dataUrl);
      return;
    }
    fileInputRef.current?.click();
  };

  const handleApplyPresetPhoto = (type: 'holstein' | 'brahman' | 'angus' | 'jersey') => {
    const tag = earTagCode.trim() || 'NEW-01';
    if (type === 'holstein') setPhotoUrl(samplePhotos.holstein(tag));
    else if (type === 'brahman') setPhotoUrl(samplePhotos.brahman(tag, 'white'));
    else if (type === 'angus') setPhotoUrl(samplePhotos.angus(tag));
    else if (type === 'jersey') setPhotoUrl(samplePhotos.jersey(tag));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!earTagCode.trim()) {
      setError('El chapeta o código visual es obligatorio.');
      return;
    }

    // 1. Check duplicate visual ear tag code in active farm
    const existingTag = await db.animals
      .where('farmId')
      .equals(selectedFarmId)
      .and(a => !a.deletedAt && a.earTagCode.toLowerCase() === earTagCode.trim().toLowerCase())
      .first();

    if (existingTag) {
      setError(`Ya existe un animal registrado con la chapeta ${earTagCode} en esta finca.`);
      return;
    }

    // 2. Check electronic RFID chip globally across all farms (ISO 11784/11785)
    if (electronicId.trim()) {
      const existingRfid = await db.animals
        .where('electronicId')
        .equalsIgnoreCase(electronicId.trim())
        .and(a => !a.deletedAt)
        .first();
      if (existingRfid) {
        setError(`El chip RFID ${electronicId} ya está registrado en la base de datos.`);
        return;
      }
    }

    if (!breedValidation.valid) {
      setError(breedValidation.error || 'Verifica la composición racial (debe sumar 100%).');
      return;
    }

    const primaryBreedName = breeds[0]?.breedName || 'Holstein';
    const resolvedPhotoUrl = photoUrl || getDefaultBreedPhoto(primaryBreedName);
    const photoFeatures = resolvedPhotoUrl
      ? await VisualSearchService.extractFeatures(resolvedPhotoUrl)
      : undefined;

    const now = Date.now();
    const todayIso = new Date().toISOString().split('T')[0];
    const parsedWeight = weightKg ? Number(weightKg) : undefined;
    const parsedAcquisitionCost = acquisitionCost ? Number(acquisitionCost) : undefined;

    const newAnimal: Animal = {
      id: generateId('anm'),
      earTagCode: earTagCode.trim(),
      electronicId: electronicId.trim() || undefined,
      tattooCode: tattooCode.trim() || undefined,
      brandMark: brandMark.trim() || undefined,
      otherIdentifiers: otherIdentifiers.trim() || undefined,
      name: name.trim() || undefined,
      species,
      gender,
      currentStage,
      purpose,
      birthDate,
      birthDateEstimated,
      currentWeightKg: parsedWeight,
      breedComposition: breeds.map((b) => ({
        breedId: b.breedId || b.breedName.toLowerCase().replace(/\s+/g, '_'),
        breedName: b.breedName.trim(),
        percentage: Number(b.percentage),
      })),
      farmId: selectedFarmId,
      lotId: lotId || undefined,
      originType,
      originSource: originSource.trim() || undefined,
      acquisitionDate: originType === 'purchased' ? acquisitionDate : birthDate,
      acquisitionCost: originType === 'purchased' ? parsedAcquisitionCost : undefined,
      conceptionMethod,
      motherId: motherId || undefined,
      fatherId: fatherId || undefined,
      motherExternalName: !motherId && motherExternalName.trim() ? motherExternalName.trim() : undefined,
      fatherExternalName: !fatherId && fatherExternalName.trim() ? fatherExternalName.trim() : undefined,
      reproductiveStatus: gender === 'female' ? reproductiveStatus : 'no_aplica',
      lactationStatus:
        gender === 'female' && (currentStage === 'adult' || currentStage === 'juvenile')
          ? lactationStatus
          : 'no_aplica',
      stageHistory: [
        {
          stage: currentStage,
          date: todayIso,
          notes: 'Ingreso inicial al inventario',
        },
      ],
      locationHistory: [
        {
          farmId: selectedFarmId,
          lotId: lotId || undefined,
          entryDate: todayIso,
          reason: originType === 'purchased' ? 'Compra / Ingreso' : 'Nacimiento en finca',
        },
      ],
      photoUrl: resolvedPhotoUrl,
      status: 'active',
      gpsCoordinates: gpsLocation ? {
        latitude: gpsLocation.latitude,
        longitude: gpsLocation.longitude,
        accuracyMeters: gpsLocation.accuracy,
        recordedAt: now
      } : undefined,
      notes: notes.trim() || undefined,
      photoFeatures,
      createdAt: now,
      updatedAt: now,
      version: 1
    };

    setIsSaving(true);
    try {
      await saveEntityWithOutbox(db.animals, 'animal', 'create', newAnimal);
      showToast(`Animal ${newAnimal.earTagCode} registrado.`);
      onCreated(newAnimal);
      onClose();
    } catch (err) {
      console.error('[CREATE ANIMAL ERROR]', err);
      setError(formatSaveError(err, 'No se pudo registrar el animal. Intenta de nuevo.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-lg bg-ranch-100 text-ranch-700 flex items-center justify-center font-bold">
              <Tag className="w-4 h-4" />
            </div>
            <h2 className="text-base font-bold text-gray-900">Registrar Nuevo Animal</h2>
          </div>
          <button 
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs font-medium">
              {error}
            </div>
          )}

          {/* Photo Upload Section */}
          <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-2">
            <span className="block text-xs font-bold text-gray-700 flex items-center justify-between">
              <span className="flex items-center">
                <Camera className="w-4 h-4 mr-1 text-ranch-600" />
                Fotografía del Animal
              </span>
              <span className="text-[10px] text-gray-400">Requerida para Búsqueda Visual</span>
            </span>

            <div className="flex items-center gap-3">
              {photoUrl ? (
                <div className="relative w-24 h-24 rounded-xl overflow-hidden border border-gray-300 shadow-xs shrink-0 bg-white">
                  <img src={photoUrl} alt="Preview" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setPhotoUrl(undefined)}
                    className="absolute top-1 right-1 p-1 bg-rose-600 text-white rounded-md hover:bg-rose-700 shadow-xs"
                    title="Eliminar foto"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div 
                  onClick={() => void handlePickPhoto()}
                  className="w-24 h-24 border-2 border-dashed border-gray-300 hover:border-ranch-500 rounded-xl flex flex-col items-center justify-center p-2 cursor-pointer bg-white hover:bg-ranch-50/50 transition-colors shrink-0 text-center"
                >
                  <Upload className="w-5 h-5 text-gray-400 mb-1" />
                  <span className="text-[10px] font-bold text-gray-600">Subir Foto</span>
                </div>
              )}

              <div className="flex-1 space-y-1.5 text-xs">
                <p className="text-[11px] text-gray-500">
                  Sube una foto real o selecciona un prototipo según el pelaje:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleApplyPresetPhoto('holstein')}
                    className="px-2 py-1 bg-white border border-gray-200 rounded-lg text-[10px] font-semibold hover:bg-gray-100"
                  >
                    Overo (Holstein)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPresetPhoto('brahman')}
                    className="px-2 py-1 bg-white border border-gray-200 rounded-lg text-[10px] font-semibold hover:bg-gray-100"
                  >
                    Blanco (Brahman)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPresetPhoto('angus')}
                    className="px-2 py-1 bg-white border border-gray-200 rounded-lg text-[10px] font-semibold hover:bg-gray-100"
                  >
                    Negro (Angus)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPresetPhoto('jersey')}
                    className="px-2 py-1 bg-white border border-gray-200 rounded-lg text-[10px] font-semibold hover:bg-gray-100"
                  >
                    Castaño (Jersey)
                  </button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </div>
            </div>
          </div>

          {/* Farm Assignment */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Hacienda / Finca de Destino <span className="text-red-500">*</span>
            </label>
            <select
              value={selectedFarmId}
              onChange={e => setSelectedFarmId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-ranch-500 focus:bg-white"
            >
              {farms.map(f => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.location || f.country} • {f.purpose})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Chapeta / Código Visual <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={earTagCode}
                onChange={e => setEarTagCode(e.target.value)}
                placeholder="ej. HLP-108"
                className="w-full px-3 py-2 text-sm bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-ranch-500 focus:bg-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-gray-700">
                  Chip / RFID (Opcional)
                </label>
                <button
                  type="button"
                  onClick={() => onOpenScanner && onOpenScanner((code) => setElectronicId(code))}
                  className="text-[11px] font-bold text-amber-700 hover:text-amber-800 flex items-center space-x-1"
                >
                  <Radio className="w-3 h-3 text-amber-600" strokeWidth={1.5} />
                  <span>Escanear</span>
                </button>
              </div>
              <input
                type="text"
                value={electronicId}
                onChange={e => setElectronicId(e.target.value)}
                placeholder="ej. 982000412891..."
                className="w-full px-3 py-2 text-sm bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-ranch-500 focus:bg-white font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#173B33] mb-1">
                Nombre del Animal
              </label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="ej. Mariposa, Sultán..."
                className="w-full px-3 py-2 text-sm bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl focus:outline-none focus:border-[#0F3D36] focus:bg-[#FFFDF9]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#173B33] mb-1">
                Tatuaje
              </label>
              <input
                type="text"
                value={tattooCode}
                onChange={e => setTattooCode(e.target.value)}
                placeholder="ej. TAT-UB-12"
                className="w-full px-3 py-2 text-sm bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl focus:outline-none focus:border-[#0F3D36] focus:bg-[#FFFDF9] font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#173B33] mb-1">
                Hierro / Marca
              </label>
              <input
                type="text"
                value={brandMark}
                onChange={e => setBrandMark(e.target.value)}
                placeholder="ej. JR-85"
                className="w-full px-3 py-2 text-sm bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl focus:outline-none focus:border-[#0F3D36] focus:bg-[#FFFDF9] font-mono"
              />
            </div>
          </div>

          {/* Multi-Breed Composition (must sum 100%) */}
          <div className="p-3.5 bg-[#FAF6EF] rounded-2xl border border-[#E8E0D0] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#173B33]">
                Composición Racial (debe sumar 100%)
              </span>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                  breedValidation.valid
                    ? 'bg-[#EEF4E3] text-[#2F5D3A]'
                    : 'bg-[#FBE4DF] text-[#9B3321]'
                }`}
              >
                Suma: {breeds.reduce((s, b) => s + (Number(b.percentage) || 0), 0)}%
              </span>
            </div>

            <div className="space-y-2">
              {breeds.map((b, idx) => (
                <div key={b.breedId + idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    list="muumoria-cattle-breeds"
                    value={b.breedName}
                    onChange={e => updateBreedRow(idx, { breedName: e.target.value })}
                    placeholder="ej. Holstein, Normando, Jerhol..."
                    className="flex-1 px-3 py-1.5 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                  />
                  <div className="flex items-center gap-1 w-24 shrink-0">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      step="1"
                      value={b.percentage}
                      onChange={e => updateBreedRow(idx, { percentage: Number(e.target.value) })}
                      className="w-16 px-2 py-1.5 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] font-bold tabular-nums text-right"
                    />
                    <span className="text-xs font-semibold text-[#6B7A74]">%</span>
                  </div>
                  {breeds.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeBreedRow(idx)}
                      className="p-1.5 rounded-lg text-[#9B3321] hover:bg-[#FBE4DF]"
                      title="Quitar raza"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addBreedRow}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F3D36] hover:text-[#C8602F]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar cruce racial</span>
            </button>

            <datalist id="muumoria-cattle-breeds">
              {COMMON_CATTLE_BREEDS.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Sexo
              </label>
              <select
                value={gender}
                onChange={e => setGender(e.target.value as Gender)}
                className="w-full px-3 py-2 text-sm bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-ranch-500 focus:bg-white"
              >
                <option value="female">Hembra</option>
                <option value="male">Macho</option>
                <option value="castrated">Castrado / Novillo</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Etapa de Vida
              </label>
              <select
                value={currentStage}
                onChange={e => setCurrentStage(e.target.value as LifeStage)}
                className="w-full px-3 py-2 text-sm bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-ranch-500 focus:bg-white"
              >
                <option value="calf">Ternero/a</option>
                <option value="weaned">Destete</option>
                <option value="juvenile">Levante / Novilla</option>
                <option value="adult">Adulto / Vaca / Toro</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Propósito
              </label>
              <select
                value={purpose}
                onChange={e => setPurpose(e.target.value as AnimalPurpose)}
                className="w-full px-3 py-2 text-sm bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-ranch-500 focus:bg-white"
              >
                <option value="milk">Leche</option>
                <option value="beef">Carne / Ceba</option>
                <option value="dual_purpose">Doble Propósito</option>
                <option value="breeding">Reproducción</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-[#173B33]">
                  Fecha de Nacimiento
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7A74] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={birthDateEstimated}
                    onChange={e => setBirthDateEstimated(e.target.checked)}
                    className="rounded border-[#E8E0D0]"
                  />
                  <span>Estimada</span>
                </label>
              </div>
              <input
                type="date"
                value={birthDate}
                onChange={e => handleBirthDateChange(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl focus:outline-none focus:border-[#0F3D36] focus:bg-[#FFFDF9]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#173B33] mb-1">
                Peso Inicial / Actual (kg)
              </label>
              <input
                type="number"
                step="0.5"
                value={weightKg}
                onChange={e => setWeightKg(e.target.value)}
                placeholder="450"
                className="w-full px-3 py-2 text-sm bg-[#FAF6EF] border border-[#E8E0D0] rounded-xl focus:outline-none focus:border-[#0F3D36] focus:bg-[#FFFDF9]"
              />
            </div>
          </div>

          {/* Independent Productive / Reproductive / Lactation Status (females) */}
          {gender === 'female' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-[#FAF6EF] rounded-2xl border border-[#E8E0D0]">
              <div>
                <label className="block text-xs font-bold text-[#173B33] mb-1">
                  Estado reproductivo
                </label>
                <select
                  value={reproductiveStatus}
                  onChange={e => setReproductiveStatus(e.target.value as ReproductiveStatus)}
                  className="w-full px-3 py-2 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                >
                  <option value="preservicio">Novilla preservicio / cría</option>
                  <option value="servida_por_confirmar">Servida (por confirmar preñez)</option>
                  <option value="prenada_confirmada">Preñada confirmada</option>
                  <option value="vacia_abierta">Vacía / Abierta</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#173B33] mb-1">
                  Estado de lactancia / hato
                </label>
                <select
                  value={lactationStatus}
                  onChange={e => setLactationStatus(e.target.value as LactationStatus)}
                  className="w-full px-3 py-2 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                >
                  <option value="lactante_hato">Parida / En ordeño (Hato)</option>
                  <option value="seca_horra">Seca / Horra</option>
                  <option value="preparto">Preparto</option>
                  <option value="no_aplica">No aplica (cría / levante)</option>
                </select>
              </div>
            </div>
          )}

          {/* Origin & Acquisition */}
          <div className="p-3.5 bg-[#FAF6EF] rounded-2xl border border-[#E8E0D0] space-y-2.5">
            <span className="block text-xs font-bold text-[#173B33]">Procedencia y Adquisición</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#6B7A74] mb-1">Origen</label>
                <select
                  value={originType}
                  onChange={e => setOriginType(e.target.value as AnimalOriginType)}
                  className="w-full px-3 py-2 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                >
                  <option value="farm_born">Nacido en finca</option>
                  <option value="purchased">Compra / Ingreso externo</option>
                </select>
              </div>

              {originType === 'purchased' && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#6B7A74] mb-1">
                    Valor de compra ({selectedFarmCurrency})
                  </label>
                  <input
                    type="number"
                    step="1000"
                    value={acquisitionCost}
                    onChange={e => setAcquisitionCost(e.target.value)}
                    placeholder="ej. 4500000"
                    className="w-full px-3 py-2 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                  />
                </div>
              )}
            </div>

            {originType === 'purchased' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#6B7A74] mb-1">
                    Procedencia / Vendedor / Subasta
                  </label>
                  <input
                    type="text"
                    value={originSource}
                    onChange={e => setOriginSource(e.target.value)}
                    placeholder="ej. Subasta Chiquinquirá / Finca El Cedro"
                    className="w-full px-3 py-2 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#6B7A74] mb-1">
                    Fecha de ingreso
                  </label>
                  <input
                    type="date"
                    value={acquisitionDate}
                    onChange={e => setAcquisitionDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Genealogy & Conception */}
          <div className="p-3.5 bg-[#FAF6EF] rounded-2xl border border-[#E8E0D0] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#173B33]">Genealogía y Método de Concepción</span>
              <select
                value={conceptionMethod}
                onChange={e => setConceptionMethod(e.target.value as ConceptionMethod)}
                className="px-2.5 py-1 text-[11px] font-semibold bg-[#FFFDF9] border border-[#E8E0D0] rounded-[8px]"
              >
                <option value="artificial_insemination">Inseminación artificial</option>
                <option value="embryo_transfer">Transferencia de embriones (T.E.)</option>
                <option value="natural_service">Monta natural</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#6B7A74] mb-1">Madre</label>
                <select
                  value={motherId}
                  onChange={e => setMotherId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                >
                  <option value="">Madre externa / desconocida</option>
                  {femaleCandidates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.earTagCode} {m.name ? `· ${m.name}` : ''}
                    </option>
                  ))}
                </select>
                {!motherId && (
                  <input
                    type="text"
                    value={motherExternalName}
                    onChange={e => setMotherExternalName(e.target.value)}
                    placeholder="Nombre o chapeta madre externa"
                    className="mt-1.5 w-full px-2.5 py-1.5 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                  />
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#6B7A74] mb-1">Padre / Toro / Pajilla</label>
                <select
                  value={fatherId}
                  onChange={e => setFatherId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                >
                  <option value="">Toro / pajilla externa</option>
                  {maleCandidates.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.earTagCode} {p.name ? `· ${p.name}` : ''}
                    </option>
                  ))}
                </select>
                {!fatherId && (
                  <input
                    type="text"
                    value={fatherExternalName}
                    onChange={e => setFatherExternalName(e.target.value)}
                    placeholder="Nombre toro o código de pajilla"
                    className="mt-1.5 w-full px-2.5 py-1.5 text-xs bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px]"
                  />
                )}
              </div>
            </div>
          </div>

          {/* GPS Capture of Animal Location / Potrero */}
          <div className="p-3 bg-gray-50 rounded-2xl border border-gray-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1.5 text-xs font-bold text-gray-800">
                <MapPin className="w-4 h-4 text-emerald-600" />
                <span>Geolocalización GPS (Potrero de Nacimiento / Finca)</span>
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
                    Capturar GPS
                  </>
                )}
              </button>
            </div>

            {gpsLocation && (
              <div className="mt-2 text-xs text-emerald-800 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <div>
                  <div className="font-bold flex items-center space-x-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
                    <span>{GpsService.validateAgainstFarm(gpsLocation).statusText}</span>
                  </div>
                  <div className="text-[10px] text-emerald-600 font-mono mt-0.5">
                    Lat: {gpsLocation.latitude.toFixed(5)}, Lon: {gpsLocation.longitude.toFixed(5)} (±{gpsLocation.accuracy}m)
                  </div>
                </div>
                <a
                  href={GpsService.getGoogleMapsUrl(gpsLocation.latitude, gpsLocation.longitude)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] font-bold text-blue-600 hover:underline bg-white px-2 py-1 rounded-lg border border-emerald-200 shrink-0 text-center"
                >
                  Ver en Mapa ↗
                </a>
              </div>
            )}

            {gpsError && (
              <div className="mt-1 text-[11px] text-rose-600">
                {gpsError}
              </div>
            )}
          </div>

          {lots.length > 0 && (
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Asignar a Lote
              </label>
              <select
                value={lotId}
                onChange={e => setLotId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-ranch-500 focus:bg-white"
              >
                <option value="">Sin lote específico</option>
                {lots.map(l => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Notas u Observaciones
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Genealogía, señas particulares, historial de salud..."
              className="w-full px-3 py-2 text-sm bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-ranch-500 focus:bg-white"
            />
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end space-x-3 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl text-gray-600 hover:bg-gray-100 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center px-5 py-2 text-xs font-bold rounded-xl bg-ranch-600 hover:bg-ranch-700 text-white shadow-xs transition-colors disabled:opacity-60"
            >
              {isSaving ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Save className="w-4 h-4 mr-1.5" />}
              Guardar Animal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
