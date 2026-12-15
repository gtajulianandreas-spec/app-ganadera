import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Filter,
  Download,
  Upload,
  Scale,
  Tag,
  Camera,
  LayoutGrid,
  List,
  Building2,
  Radio,
  ChevronRight,
  PawPrint,
  Users,
  Wifi,
  FileText
} from 'lucide-react';
import type { Animal, Lot, Farm } from '../../types/animal';
import { resolveAnimalPhoto } from '../../services/samplePhotos';
import { Button, Card, Badge, PageHeader, KpiStrip } from '../ui';

interface AnimalListProps {
  animals: Animal[];
  lots: Lot[];
  farms?: Farm[];
  currentFarmId?: string;
  externalSearch?: string;
  onSelectAnimal: (animal: Animal) => void;
  onOpenCreate: () => void;
  onOpenBulk: () => void;
  onOpenScanner?: () => void;
  onOpenVisualSearch?: () => void;
}

export const AnimalList: React.FC<AnimalListProps> = ({
  animals,
  lots,
  farms = [],
  currentFarmId = 'all',
  externalSearch = '',
  onSelectAnimal,
  onOpenCreate,
  onOpenBulk,
  onOpenScanner,
  onOpenVisualSearch
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [purposeFilter, setPurposeFilter] = useState<'all' | Animal['purpose']>('all');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [selectedGender, setSelectedGender] = useState<string>('all');
  const [selectedStage, setSelectedStage] = useState<string>('all');
  const [selectedLotId, setSelectedLotId] = useState<string>('all');
  const [includeInactive, setIncludeInactive] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'tag_asc' | 'weight_desc' | 'weight_asc' | 'recent'>('tag_asc');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');

  const lotMap = useMemo(() => new Map(lots.map((l) => [l.id, l])), [lots]);
  const farmMap = useMemo(() => new Map(farms.map((f) => [f.id, f])), [farms]);

  const effectiveSearch = (searchTerm || externalSearch).trim().toLowerCase();

  const purposeCounts = useMemo(() => ({
    all: animals.length,
    milk: animals.filter((a) => a.purpose === 'milk').length,
    beef: animals.filter((a) => a.purpose === 'beef').length,
    dual_purpose: animals.filter((a) => a.purpose === 'dual_purpose').length,
    breeding: animals.filter((a) => a.purpose === 'breeding').length,
  }), [animals]);

  const purposeScopedAnimals = useMemo(
    () => (purposeFilter === 'all' ? animals : animals.filter((a) => a.purpose === purposeFilter)),
    [animals, purposeFilter]
  );

  const herdStats = useMemo(() => {
    const active = purposeScopedAnimals.filter((a) => a.status === 'active');
    const females = active.filter((a) => a.gender === 'female').length;
    const males = active.length - females;
    const weighted = active.filter(
      (a) => typeof a.currentWeightKg === 'number' && a.currentWeightKg > 0
    );
    const totalWeightKg = Math.round(
      weighted.reduce((sum, a) => sum + (a.currentWeightKg || 0), 0)
    );
    const avgWeightKg =
      weighted.length > 0 ? Math.round(totalWeightKg / weighted.length) : 0;
    const rfidCount = active.filter((a) => Boolean(a.electronicId)).length;

    return {
      activeCount: active.length,
      females,
      males,
      avgWeightKg,
      totalWeightKg,
      rfidCount,
    };
  }, [purposeScopedAnimals]);

  const hasActiveFilters =
    effectiveSearch !== '' ||
    purposeFilter !== 'all' ||
    selectedGender !== 'all' ||
    selectedStage !== 'all' ||
    selectedLotId !== 'all' ||
    includeInactive;

  const resetFilters = () => {
    setSearchTerm('');
    setPurposeFilter('all');
    setSelectedGender('all');
    setSelectedStage('all');
    setSelectedLotId('all');
    setIncludeInactive(false);
  };

  // Filter & sort animals (exclude sold/deceased/transferred from active inventory unless toggled)
  const filteredAnimals = useMemo(() => {
    const list = purposeScopedAnimals.filter((a) => {
      const isActiveStatus = a.status === 'active' || a.status === 'quarantined';
      if (!includeInactive && !isActiveStatus) return false;

      const matchesSearch =
        !effectiveSearch ||
        a.earTagCode.toLowerCase().includes(effectiveSearch) ||
        (a.name && a.name.toLowerCase().includes(effectiveSearch)) ||
        (a.electronicId && a.electronicId.toLowerCase().includes(effectiveSearch)) ||
        (a.tattooCode && a.tattooCode.toLowerCase().includes(effectiveSearch)) ||
        (a.brandMark && a.brandMark.toLowerCase().includes(effectiveSearch)) ||
        (a.otherIdentifiers && a.otherIdentifiers.toLowerCase().includes(effectiveSearch));

      const matchesGender = selectedGender === 'all' || a.gender === selectedGender;
      const matchesStage = selectedStage === 'all' || a.currentStage === selectedStage;
      const matchesLot = selectedLotId === 'all' || a.lotId === selectedLotId;

      return matchesSearch && matchesGender && matchesStage && matchesLot;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'weight_desc') return (b.currentWeightKg || 0) - (a.currentWeightKg || 0);
      if (sortBy === 'weight_asc') return (a.currentWeightKg || 0) - (b.currentWeightKg || 0);
      if (sortBy === 'recent') return (b.updatedAt || 0) - (a.updatedAt || 0);
      return a.earTagCode.localeCompare(b.earTagCode, 'es', { numeric: true });
    });
  }, [
    purposeScopedAnimals,
    includeInactive,
    effectiveSearch,
    selectedGender,
    selectedStage,
    selectedLotId,
    sortBy,
  ]);

  const handleExportExcel = async () => {
    const { ExcelService } = await import('../../services/excelService');
    const blob = await ExcelService.exportAnimalsToExcel(filteredAnimals);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Inventario_Ganado_${new Date().toISOString().split('T')[0]}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async () => {
    const { exportTableToPdf } = await import('../../services/reportExportService');
    const activeFarm = farms?.find(f => f.id === currentFarmId);
    exportTableToPdf({
      title: 'Inventario de Ganado',
      subtitle: `${filteredAnimals.length} animales filtrados`,
      farmName: activeFarm?.name || 'Consolidado de Fincas',
      columns: ['Chapeta', 'Nombre', 'Sexo', 'Etapa', 'Raza', 'Peso (kg)', 'Estado'],
      rows: filteredAnimals.map(a => [
        a.earTagCode,
        a.name || '—',
        a.gender,
        stageLabel(a.currentStage, a.gender),
        a.breedComposition.map(b => `${b.percentage}% ${b.breedName}`).join(', '),
        a.currentWeightKg ?? '—',
        a.status,
      ]),
    });
  };

  const stageLabel = (stage: Animal['currentStage'], gender?: Animal['gender']) => {
    if (stage === 'calf') return gender === 'female' ? 'Ternera (cría)' : 'Ternero (cría)';
    if (stage === 'weaned') return 'Levante';
    if (stage === 'juvenile') return gender === 'female' ? 'Novilla' : 'Novillo';
    return gender === 'female' ? 'Vaca' : 'Toro';
  };

  const statusBadgeInfo = (animal: Animal): { label: string; variant: 'success' | 'warning' | 'danger' | 'neutral' } => {
    if (animal.status === 'sold') return { label: 'Vendido', variant: 'neutral' };
    if (animal.status === 'deceased') return { label: 'Fallecido', variant: 'danger' };
    if (animal.status === 'transferred') return { label: 'Trasladado', variant: 'neutral' };
    if (animal.status === 'quarantined') return { label: 'Cuarentena', variant: 'warning' };
    if (animal.reproductiveStatus === 'prenada_confirmada') return { label: 'Preñada', variant: 'success' };
    if (animal.lactationStatus === 'seca_horra') return { label: 'Seca / Horra', variant: 'warning' };
    if (animal.lactationStatus === 'preparto') return { label: 'Preparto', variant: 'warning' };
    return { label: 'Activo', variant: 'success' };
  };

  const purposeLabel = (purpose: Animal['purpose']) => {
    if (purpose === 'milk') return 'Leche';
    if (purpose === 'beef') return 'Carne';
    if (purpose === 'breeding') return 'Cría';
    return 'Doble';
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <PageHeader
        title="Inventario de ganado"
        subtitle={
          hasActiveFilters
            ? `${filteredAnimals.length} de ${animals.length} animales mostrados`
            : `${animals.length} ${animals.length === 1 ? 'animal registrado' : 'animales registrados'}`
        }
        actions={
          <>
            <Button
              variant="primary"
              size="md"
              onClick={onOpenCreate}
              leftIcon={<Plus className="w-4 h-4" strokeWidth={2} />}
            >
              Nuevo animal
            </Button>

            <Button
              variant="secondary"
              size="md"
              onClick={onOpenBulk}
              leftIcon={<Upload className="w-4 h-4 text-[#486859]" strokeWidth={1.6} />}
            >
              Importar
            </Button>

            {onOpenVisualSearch && (
              <Button
                variant="secondary"
                size="md"
                onClick={onOpenVisualSearch}
                leftIcon={<Camera className="w-4 h-4 text-[#486859]" strokeWidth={1.6} />}
              >
                Buscar por foto
              </Button>
            )}
            <Button
              variant="secondary"
              size="md"
              onClick={handleExportExcel}
              leftIcon={<Download className="w-4 h-4 text-[#2F5D3A]" strokeWidth={1.6} />}
            >
              Excel
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={handleExportPdf}
              leftIcon={<FileText className="w-4 h-4 text-[#C8602F]" strokeWidth={1.6} />}
            >
              PDF
            </Button>
          </>
        }
      />

      {/* 4-Column KPI Strip (scoped to active purpose switch so dairy/beef weights never mix) */}
      <KpiStrip
        items={[
          {
            label: 'Cabezas activas',
            value: herdStats.activeCount,
            icon: <PawPrint className="w-5 h-5" strokeWidth={1.6} />,
          },
          {
            label: 'Hembras / machos',
            value: `${herdStats.females} / ${herdStats.males}`,
            icon: <Users className="w-5 h-5" strokeWidth={1.6} />,
          },
          {
            label: 'Peso promedio',
            value: herdStats.avgWeightKg > 0 ? `${herdStats.avgWeightKg} kg` : '—',
            subtext: herdStats.totalWeightKg > 0 ? `Total: ${herdStats.totalWeightKg.toLocaleString('es-CO')} kg` : undefined,
            icon: <Scale className="w-5 h-5" strokeWidth={1.6} />,
          },
          {
            label: 'RFID identificados',
            value: herdStats.rfidCount,
            icon: <Wifi className="w-5 h-5" strokeWidth={1.6} />,
          },
        ]}
      />

      {/* Main Inventory Table / Card Container */}
      <Card padding="none" className="overflow-hidden">
        {/* Integrated Toolbar */}
        <div className="p-4 border-b border-[#E8E0D0] space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Purpose Switch Pills (isolates KPIs & table by purpose) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0" role="tablist" aria-label="Filtrar por tipo de propósito">
              {[
                { id: 'all', label: `Todos (${purposeCounts.all})` },
                { id: 'milk', label: `Leche (${purposeCounts.milk})` },
                { id: 'beef', label: `Carne (${purposeCounts.beef})` },
                { id: 'dual_purpose', label: `Doble (${purposeCounts.dual_purpose})` },
                { id: 'breeding', label: `Cría (${purposeCounts.breeding})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={purposeFilter === tab.id}
                  onClick={() => setPurposeFilter(tab.id as any)}
                  className={`px-3.5 py-1.5 rounded-[10px] text-[13px] font-semibold transition-colors whitespace-nowrap ${
                    purposeFilter === tab.id
                      ? 'bg-[#C5D9A3] text-[#173B33]'
                      : 'bg-[#FAF6EF] text-[#6B7A74] hover:text-[#173B33] border border-[#E8E0D0]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search + Filter + View Toggle + RFID */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-none sm:w-64 min-w-[200px]">
                <Search
                  className="w-4 h-4 text-[#6B7A74] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.6}
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  aria-label="Buscar por chapeta, nombre o RFID"
                  placeholder="Buscar chapeta, nombre o RFID"
                  className="w-full h-9 pl-9 pr-3 rounded-[10px] bg-[#FAF6EF] border border-[#E8E0D0] text-[13px] text-[#173B33] placeholder-[#6B7A74] focus:bg-[#FFFDF9] focus:border-[#0F3D36] transition-colors"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowAdvancedFilters((prev) => !prev)}
                className={`h-9 px-3 rounded-[10px] border text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  showAdvancedFilters || selectedGender !== 'all' || selectedStage !== 'all' || selectedLotId !== 'all'
                    ? 'bg-[#EEF4E3] border-[#C5D9A3] text-[#173B33]'
                    : 'bg-[#FFFDF9] border-[#E8E0D0] text-[#173B33] hover:bg-[#FAF6EF]'
                }`}
              >
                <Filter className="w-3.5 h-3.5 text-[#486859]" strokeWidth={1.6} />
                <span>Filtrar</span>
              </button>

              {/* Segmented View Toggle */}
              <div className="flex items-center bg-[#FAF6EF] p-0.5 rounded-[10px] border border-[#E8E0D0]">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  aria-label="Vista de lista"
                  title="Vista de lista"
                  className={`w-8 h-8 rounded-[8px] flex items-center justify-center transition-colors ${
                    viewMode === 'table'
                      ? 'bg-[#C5D9A3] text-[#173B33]'
                      : 'text-[#6B7A74] hover:text-[#173B33]'
                  }`}
                >
                  <List className="w-4 h-4" strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Vista de cuadrícula"
                  title="Vista de cuadrícula"
                  className={`w-8 h-8 rounded-[8px] flex items-center justify-center transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-[#C5D9A3] text-[#173B33]'
                      : 'text-[#6B7A74] hover:text-[#173B33]'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" strokeWidth={1.6} />
                </button>
              </div>

              {onOpenScanner && (
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="h-9 px-3 rounded-[10px] bg-[#FFFDF9] hover:bg-[#FAF6EF] border border-[#E8E0D0] text-[13px] font-semibold text-[#173B33] inline-flex items-center gap-1.5 transition-colors"
                  title="Lector de Chip RFID / NFC"
                >
                  <Radio className="w-3.5 h-3.5 text-[#486859]" strokeWidth={1.6} />
                  <span>RFID</span>
                </button>
              )}
            </div>
          </div>

          {/* Expandable Advanced Filter Row */}
          {showAdvancedFilters && (
            <div className="pt-3 border-t border-[#E8E0D0] grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs">
              <select
                value={selectedStage}
                onChange={(e) => setSelectedStage(e.target.value)}
                aria-label="Filtrar por etapa"
                className="px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] font-medium text-[#173B33] text-xs"
              >
                <option value="all">Todas las etapas</option>
                <option value="calf">Ternero / Cría</option>
                <option value="weaned">Destete</option>
                <option value="juvenile">Levante / Novillo</option>
                <option value="adult">Adulto</option>
              </select>

              <select
                value={selectedGender}
                onChange={(e) => setSelectedGender(e.target.value)}
                aria-label="Filtrar por sexo"
                className="px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] font-medium text-[#173B33] text-xs"
              >
                <option value="all">Todos los sexos</option>
                <option value="female">Hembra</option>
                <option value="male">Macho entero</option>
                <option value="castrated">Castrado</option>
              </select>

              <select
                value={selectedLotId}
                onChange={(e) => setSelectedLotId(e.target.value)}
                aria-label="Filtrar por lote"
                className="px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] font-medium text-[#173B33] text-xs"
              >
                <option value="all">Todos los lotes</option>
                {lots.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                aria-label="Ordenar animales"
                className="px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] font-medium text-[#173B33] text-xs"
              >
                <option value="tag_asc">Orden: Chapeta (A–Z)</option>
                <option value="weight_desc">Orden: Mayor peso</option>
                <option value="weight_asc">Orden: Menor peso</option>
                <option value="recent">Orden: Más recientes</option>
              </select>

              <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] font-medium text-[#173B33] text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(e) => setIncludeInactive(e.target.checked)}
                />
                <span>Ver bajas y ventas</span>
              </label>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-3 py-2 rounded-[10px] text-xs font-semibold text-[#C8602F] bg-[#F9E6DD]/70 hover:bg-[#F9E6DD] transition-colors"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          )}
        </div>

        {/* Table Mode */}
        {viewMode === 'table' ? (
          <>
            {/* Mobile Compact Card List (< md) */}
            <div className="md:hidden divide-y divide-[#E8E0D0]">
              {filteredAnimals.length === 0 ? (
                <div className="py-12 px-5 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#EEF4E3] text-[#2F5D3A] flex items-center justify-center mx-auto">
                    <PawPrint className="w-6 h-6" strokeWidth={1.6} />
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#173B33]">
                      {hasActiveFilters
                        ? 'Sin resultados'
                        : '¡Tu finca está lista!'}
                    </h3>
                    <p className="text-[#6B7A74] text-xs font-medium mt-1 max-w-xs mx-auto">
                      {hasActiveFilters
                        ? 'No se encontraron animales con los filtros seleccionados.'
                        : 'Paso 2: Registra tu primera vaca o novillo (ej. Chapeta HLP-101 · Mariposa · Holstein) o importa un lote desde Excel.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={hasActiveFilters ? resetFilters : onOpenCreate}
                    >
                      {hasActiveFilters ? 'Limpiar filtros' : '+ Nuevo animal'}
                    </Button>
                    {!hasActiveFilters && (
                      <Button variant="secondary" size="sm" onClick={onOpenBulk}>
                        Importar Excel
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                filteredAnimals.map((animal) => {
                  const lot = animal.lotId ? lotMap.get(animal.lotId) : undefined;
                  const breedSummary =
                    animal.breedComposition.map((b) => b.breedName).join(' × ') || 'Mestizo';

                  return (
                    <button
                      key={animal.id}
                      type="button"
                      onClick={() => onSelectAnimal(animal)}
                      className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-[#F7F2E7] transition-colors"
                    >
                      <div className="flex items-center space-x-3.5 min-w-0">
                        <div className="w-12 h-12 rounded-full overflow-hidden border border-[#E8E0D0] shrink-0 bg-[#F1EADB]">
                          <img
                            src={resolveAnimalPhoto(animal.photoUrl, animal.breedComposition)}
                            alt={animal.name || animal.earTagCode}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[#173B33] text-[14px] truncate">
                              {animal.name || animal.earTagCode}
                            </span>
                            <Badge variant={statusBadgeInfo(animal).variant} className="text-[10px] px-2 py-0.5">
                              {statusBadgeInfo(animal).label}
                            </Badge>
                          </div>
                          <div className="text-xs text-[#6B7A74] font-mono mt-0.5">
                            {animal.earTagCode} · {breedSummary}
                          </div>
                          <div className="flex items-center gap-2 mt-1 text-xs text-[#173B33]">
                            <span className="font-semibold tabular-nums">
                              {animal.currentWeightKg ? `${animal.currentWeightKg} kg` : '—'}
                            </span>
                            {lot && <span className="text-[#6B7A74]">· {lot.name}</span>}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#6B7A74] shrink-0" strokeWidth={1.6} />
                    </button>
                  );
                })
              )}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#F1EADB] border-b border-[#E8E0D0]">
                  <tr className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6B7A74]">
                    <th className="py-3.5 pl-5 pr-2.5">Animal</th>
                    <th className="py-3.5 px-2.5">Raza</th>
                    {currentFarmId === 'all' && <th className="py-3.5 px-2.5">Hacienda</th>}
                    <th className="py-3.5 px-2.5">Sexo y etapa</th>
                    <th className="py-3.5 px-2.5">Lote</th>
                    <th className="py-3.5 px-2.5 text-right">Peso</th>
                    <th className="py-3.5 px-2.5">Propósito</th>
                    <th className="py-3.5 px-2.5">Estado</th>
                    <th className="py-3.5 pl-2 pr-5 text-right" aria-label="Abrir ficha" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E0D0]/80 text-[14px]">
                  {filteredAnimals.length === 0 ? (
                    <tr>
                      <td
                        colSpan={currentFarmId === 'all' ? 9 : 8}
                        className="py-14 px-6 text-center"
                      >
                        <div className="max-w-md mx-auto space-y-3">
                          <div className="w-12 h-12 rounded-2xl bg-[#EEF4E3] text-[#2F5D3A] flex items-center justify-center mx-auto">
                            <PawPrint className="w-6 h-6" strokeWidth={1.6} />
                          </div>
                          <div>
                            <h3 className="font-display text-lg font-bold text-[#173B33]">
                              {hasActiveFilters
                                ? 'No hay coincidencias'
                                : '¡Tu finca está lista! Agrega tu primer animal'}
                            </h3>
                            <p className="text-[#6B7A74] text-[13px] font-medium mt-1">
                              {hasActiveFilters
                                ? 'No se encontraron animales con los filtros seleccionados.'
                                : 'Paso 2 de 2: Registra tus vacas o lotes de ceba (ej. Chapeta HLP-101 · Mariposa · Holstein) o importa tu inventario desde Excel.'}
                            </p>
                          </div>
                          <div className="flex items-center justify-center gap-2.5 pt-1">
                            <Button
                              variant="primary"
                              size="md"
                              onClick={hasActiveFilters ? resetFilters : onOpenCreate}
                            >
                              {hasActiveFilters ? 'Limpiar filtros' : '+ Nuevo animal'}
                            </Button>
                            {!hasActiveFilters && (
                              <Button variant="secondary" size="md" onClick={onOpenBulk}>
                                Importar Excel
                              </Button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredAnimals.map((animal) => {
                      const lot = animal.lotId ? lotMap.get(animal.lotId) : undefined;
                      const farm = farmMap.get(animal.farmId);
                      const breedSummary =
                        animal.breedComposition.map((b) => b.breedName).join(' × ') || 'Mestizo';

                      return (
                        <tr
                          key={animal.id}
                          onClick={() => onSelectAnimal(animal)}
                          className="h-[78px] hover:bg-[#F7F2E7] transition-colors cursor-pointer group"
                        >
                          {/* Circular Avatar + Bold Name + Ear Tag Code */}
                          <td className="py-3 pl-5 pr-2.5">
                            <div className="flex items-center space-x-3">
                              <div className="w-11 h-11 rounded-full overflow-hidden border border-[#E8E0D0] shrink-0 bg-[#F1EADB]">
                                <img
                                  src={resolveAnimalPhoto(animal.photoUrl, animal.breedComposition)}
                                  alt={animal.name || animal.earTagCode}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-[#173B33] group-hover:text-[#C8602F] transition-colors truncate">
                                  {animal.name || `Animal ${animal.earTagCode}`}
                                </div>
                                <div className="text-xs text-[#6B7A74] font-mono mt-0.5 flex items-center gap-1.5 whitespace-nowrap">
                                  <span>{animal.earTagCode}</span>
                                  {animal.electronicId && (
                                    <span className="px-1.5 py-0.2 rounded bg-[#EEF4E3] text-[#2F5D3A] text-[10px] font-semibold">
                                      RFID
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Breed */}
                          <td className="py-3 px-2.5 text-[#173B33] font-medium whitespace-nowrap">
                            {breedSummary}
                          </td>

                          {/* Farm (Global View) */}
                          {currentFarmId === 'all' && (
                            <td className="py-3 px-2.5 text-xs font-medium text-[#6B7A74] whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <Building2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                                {farm?.name || 'Finca'}
                              </span>
                            </td>
                          )}

                          {/* Sex & Stage */}
                          <td className="py-3 px-2.5 text-[#173B33] whitespace-nowrap">
                            {stageLabel(animal.currentStage, animal.gender)}
                          </td>

                          {/* Lot */}
                          <td className="py-3 px-2.5 text-[#173B33] whitespace-nowrap">
                            {lot ? (
                              <span>{lot.name}</span>
                            ) : (
                              <span className="text-[#6B7A74] italic">Sin lote</span>
                            )}
                          </td>

                          {/* Weight */}
                          <td className="py-3 px-2.5 text-right font-semibold text-[#173B33] tabular-nums whitespace-nowrap">
                            {animal.currentWeightKg ? `${animal.currentWeightKg} kg` : '—'}
                          </td>

                          {/* Purpose */}
                          <td className="py-3 px-2.5 text-[#173B33] whitespace-nowrap">
                            {purposeLabel(animal.purpose)}
                          </td>

                          {/* Status Badge */}
                          <td className="py-3 px-2.5 whitespace-nowrap">
                            <Badge variant={statusBadgeInfo(animal).variant}>
                              {statusBadgeInfo(animal).label}
                            </Badge>
                          </td>

                          {/* Chevron */}
                          <td className="py-3 pl-2 pr-5 text-right">
                            <ChevronRight
                              className="w-4 h-4 text-[#6B7A74] group-hover:text-[#173B33] inline-block transition-colors"
                              strokeWidth={1.6}
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          /* Photo Grid Mode */
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredAnimals.length === 0 ? (
              <div className="col-span-full py-12 text-center text-[#6B7A74] font-medium">
                No se encontraron animales con los filtros seleccionados.
              </div>
            ) : (
              filteredAnimals.map((animal) => {
                const lot = animal.lotId ? lotMap.get(animal.lotId) : undefined;
                const breedSummary =
                  animal.breedComposition.map((b) => b.breedName).join(' × ') || 'Mestizo';

                return (
                  <div
                    key={animal.id}
                    onClick={() => onSelectAnimal(animal)}
                    className="bg-[#FAF6EF]/60 rounded-[16px] border border-[#E8E0D0] overflow-hidden hover:bg-[#F7F2E7] transition-all cursor-pointer group flex flex-col"
                  >
                    <div className="h-44 bg-[#F1EADB] relative overflow-hidden">
                      <img
                        src={resolveAnimalPhoto(animal.photoUrl, animal.breedComposition)}
                        alt={animal.name || animal.earTagCode}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-[8px] bg-[#0F3D36]/85 text-[#FFFDF9] font-mono font-semibold text-xs">
                        {animal.earTagCode}
                      </div>
                      <div className="absolute top-2.5 right-2.5">
                        <Badge variant="success">Activo</Badge>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between space-y-2">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-bold text-[#173B33] text-sm truncate group-hover:text-[#C8602F] transition-colors">
                            {animal.name || `Animal ${animal.earTagCode}`}
                          </h4>
                          <span className="text-xs font-bold text-[#173B33] tabular-nums shrink-0">
                            {animal.currentWeightKg ? `${animal.currentWeightKg} kg` : '—'}
                          </span>
                        </div>
                        <p className="text-xs text-[#6B7A74] truncate mt-0.5">{breedSummary}</p>
                      </div>

                      <div className="pt-2 border-t border-[#E8E0D0] flex items-center justify-between text-xs">
                        <span className="text-[#6B7A74] truncate">
                          {lot ? lot.name : 'Sin lote'}
                        </span>
                        <span className="text-[#C8602F] font-semibold inline-flex items-center gap-0.5">
                          Ver ficha <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </Card>
    </div>
  );
};
