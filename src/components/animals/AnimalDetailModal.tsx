import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Tag, 
  Scale, 
  Milk, 
  GitBranch, 
  HeartPulse, 
  Calendar, 
  Clock, 
  Award, 
  Plus,
  AlertCircle,
  Camera,
  Upload,
  Pencil,
  Check,
  CheckCircle2
} from 'lucide-react';
import type { Animal, Lot, Farm } from '../../types/animal';
import type { MilkingRecord, WeightRecord, HealthRecord } from '../../types/production';
import type { ReproductionEvent } from '../../types/reproduction';
import { db } from '../../db';
import { saveEntityWithOutbox } from '../../db/mutations';
import { ReproductionEngine } from '../../services/reproductionEngine';
import { VisualSearchService } from '../../services/visualSearchService';
import { resolveAnimalPhoto } from '../../services/samplePhotos';
import { syncEngine } from '../../sync/engine';
import { generateId } from '../../utils/id';

interface AnimalDetailModalProps {
  animal: Animal;
  lot?: Lot;
  lots?: Lot[];
  farms?: Farm[];
  onClose: () => void;
  onRefresh?: () => void;
}

export const AnimalDetailModal: React.FC<AnimalDetailModalProps> = ({
  animal,
  lot,
  lots = [],
  farms = [],
  onClose,
  onRefresh
}) => {
  const [currentAnimal, setCurrentAnimal] = useState<Animal>(animal);
  const [activeTab, setActiveTab] = useState<'overview' | 'milk' | 'weights' | 'reproduction' | 'health'>('overview');
  const [currentPhoto, setCurrentPhoto] = useState<string | undefined>(() =>
    resolveAnimalPhoto(animal.photoUrl, animal.breedComposition)
  );
  const [milkRecords, setMilkRecords] = useState<MilkingRecord[]>([]);
  const [weightRecords, setWeightRecords] = useState<WeightRecord[]>([]);
  const [reproEvents, setReproEvents] = useState<ReproductionEvent[]>([]);
  const [healthRecords, setHealthRecords] = useState<HealthRecord[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Edit Profile State
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editName, setEditName] = useState(animal.name || '');
  const [editEarTag, setEditEarTag] = useState(animal.earTagCode);
  const [editRfid, setEditRfid] = useState(animal.electronicId || '');
  const [editBreed, setEditBreed] = useState(animal.breedComposition[0]?.breedName || 'Mestizo');
  const [editGender, setEditGender] = useState<Animal['gender']>(animal.gender);
  const [editBirthDate, setEditBirthDate] = useState(animal.birthDate);
  const [editStage, setEditStage] = useState<Animal['currentStage']>(animal.currentStage);
  const [editPurpose, setEditPurpose] = useState<Animal['purpose']>(animal.purpose);
  const [editLotId, setEditLotId] = useState(animal.lotId || '');
  const [editFarmId, setEditFarmId] = useState(animal.farmId);
  const [editStatus, setEditStatus] = useState<Animal['status']>(animal.status);
  const [editNotes, setEditNotes] = useState(animal.notes || '');

  // Quick Reproductive Check State
  const [showReproCheckForm, setShowReproCheckForm] = useState(false);
  const [checkDate, setCheckDate] = useState(new Date().toISOString().split('T')[0]);
  const [checkMethod, setCheckMethod] = useState<'Palpación rectal' | 'Ecografía' | 'Prueba sanguínea'>('Palpación rectal');
  const [checkResult, setCheckResult] = useState<'pregnant' | 'open'>('pregnant');
  const [checkGestationDays, setCheckGestationDays] = useState('60');
  const [checkNotes, setCheckNotes] = useState('');

  useEffect(() => {
    setCurrentAnimal(animal);
    setCurrentPhoto(resolveAnimalPhoto(animal.photoUrl, animal.breedComposition));
    setEditName(animal.name || '');
    setEditEarTag(animal.earTagCode);
    setEditRfid(animal.electronicId || '');
    setEditBreed(animal.breedComposition[0]?.breedName || 'Mestizo');
    setEditGender(animal.gender);
    setEditBirthDate(animal.birthDate);
    setEditStage(animal.currentStage);
    setEditPurpose(animal.purpose);
    setEditLotId(animal.lotId || '');
    setEditFarmId(animal.farmId);
    setEditStatus(animal.status);
    setEditNotes(animal.notes || '');
  }, [animal]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editEarTag.trim()) {
      setEditError('La chapeta oficial es obligatoria.');
      return;
    }

    const updatedAnimal: Animal = {
      ...currentAnimal,
      earTagCode: editEarTag.trim().toUpperCase(),
      name: editName.trim() || undefined,
      electronicId: editRfid.trim() || undefined,
      breedComposition: [
        {
          breedId: currentAnimal.breedComposition[0]?.breedId || 'custom',
          breedName: editBreed.trim() || 'Mestizo',
          percentage: currentAnimal.breedComposition[0]?.percentage || 100
        },
        ...currentAnimal.breedComposition.slice(1),
      ],
      gender: editGender,
      birthDate: editBirthDate,
      currentStage: editStage,
      purpose: editPurpose,
      lotId: editLotId || undefined,
      farmId: editFarmId,
      status: editStatus,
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

  const handleSaveQuickReproCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    let projectedCalvingDate: string | undefined;
    let mandatoryDryOffDate: string | undefined;

    if (checkResult === 'pregnant') {
      const days = Math.max(0, parseInt(checkGestationDays, 10) || 0);
      const conception = new Date(checkDate);
      conception.setDate(conception.getDate() - days);
      const dates = ReproductionEngine.calculateDates(
        conception.toISOString().split('T')[0],
        currentAnimal.species || 'bovine',
        currentAnimal.breedComposition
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

  const handleUpdatePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const compressed = await VisualSearchService.compressImage(file);
      const photoFeatures = await VisualSearchService.extractFeatures(compressed);
      const now = Date.now();
      const nextVersion = (animal.version || 1) + 1;
      await db.animals.update(animal.id, {
        photoUrl: compressed,
        photoFeatures,
        updatedAt: now,
        version: nextVersion
      });
      await syncEngine.queueAction('animal', 'update', animal.id, {
        ...animal,
        photoUrl: compressed,
        photoFeatures,
        updatedAt: now,
        version: nextVersion
      });
      setCurrentPhoto(compressed);
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error('Error updating animal photo:', err);
    }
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
                onClick={() => fileInputRef.current?.click()}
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
        <div className="flex border-b border-[#E8E0D0] px-6 space-x-6 text-xs font-semibold uppercase tracking-wider text-[#6B7A74] overflow-x-auto bg-[#FFFDF9]">
          {[
            { id: 'overview', label: 'Ficha General', icon: Tag },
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
                className={`py-3.5 flex items-center space-x-1.5 border-b-2 transition-all whitespace-nowrap ${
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
                    onClick={() => fileInputRef.current?.click()}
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

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Raza principal</label>
                      <input
                        type="text"
                        value={editBreed}
                        onChange={e => setEditBreed(e.target.value)}
                        className="w-full px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Sexo</label>
                      <select
                        value={editGender}
                        onChange={e => setEditGender(e.target.value as any)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                      >
                        <option value="female">Hembra</option>
                        <option value="male">Macho</option>
                        <option value="castrated">Castrado</option>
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
                        <option value="weaned">Destete</option>
                        <option value="juvenile">Levante / Novillo</option>
                        <option value="adult">Adulto</option>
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

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-[#173B33] mb-1">Fecha nacimiento</label>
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
                      <label className="block font-semibold text-[#173B33] mb-1">Estado</label>
                      <select
                        value={editStatus}
                        onChange={e => setEditStatus(e.target.value as any)}
                        className="w-full px-2.5 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-[#173B33]"
                      >
                        <option value="active">Activo</option>
                        <option value="dry">Seca</option>
                        <option value="quarantine">Cuarentena</option>
                        <option value="sold">Vendido</option>
                        <option value="deceased">Fallecido</option>
                      </select>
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
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-xs block font-medium">Chapeta Oficial</span>
                      <span className="text-sm font-bold text-[#173B33]">{currentAnimal.earTagCode}</span>
                    </div>
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-xs block font-medium">Chip RFID / NFC</span>
                      <span className="text-sm font-mono font-medium text-[#173B33] truncate block">
                        {currentAnimal.electronicId || 'No asignado'}
                      </span>
                    </div>
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-xs block font-medium">Fecha Nacimiento</span>
                      <span className="text-sm font-semibold text-[#173B33]">{currentAnimal.birthDate}</span>
                    </div>
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-xs block font-medium">Sexo y Etapa</span>
                      <span className="text-sm font-semibold text-[#173B33] capitalize">
                        {currentAnimal.gender === 'female' ? 'Hembra' : 'Macho'} • {currentAnimal.currentStage}
                      </span>
                    </div>
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-xs block font-medium">Propósito Zootécnico</span>
                      <span className="text-sm font-semibold text-[#173B33] capitalize">{currentAnimal.purpose}</span>
                    </div>
                    <div className="bg-[#FAF6EF] p-3.5 rounded-2xl border border-[#E8E0D0]">
                      <span className="text-[#6B7A74] text-xs block font-medium">Estado del Animal</span>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#DDEBC8] text-[#2F5D3A]">
                        {currentAnimal.status.toUpperCase()}
                      </span>
                    </div>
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
