import React, { useState, useRef, useEffect } from 'react';
import {
  GitBranch,
  Milk,
  Scale,
  DollarSign,
  Layers,
  Sparkles,
  Database,
  HeartPulse,
  Dna,
  ChevronDown,
  Globe,
  Building2,
  Check,
  Plus,
  RefreshCw,
  WifiOff,
  X,
  PawPrint,
  Pencil,
  ShieldCheck,
  Crown,
  Users,
  Home,
  Sprout,
  Package,
  Wheat,
  Calculator,
  FileCheck2,
  Leaf
} from 'lucide-react';
import { syncEngine } from '../../sync/engine';
import type { SyncStatus } from '../../types/sync';
import type { Farm } from '../../types/animal';
import { useFarmContext } from '../../context/FarmContext';
import { useOptionalAuth } from '../../context/AuthContext';
import { canRoleViewFinances, resolveFarmProfileCapabilities } from '../../services/farmProfileService';

export type AppTab =
  | 'home'
  | 'animals'
  | 'pastures'
  | 'reproduction'
  | 'milking'
  | 'weights'
  | 'zootechnician'
  | 'finance'
  | 'health'
  | 'inventory'
  | 'nutrition'
  | 'calculators'
  | 'compliance'
  | 'ecosystem'
  | 'bulk'
  | 'ai'
  | 'backup'
  | 'admin';

interface SidebarProps {
  currentTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenCreateFarm?: () => void;
  onEditFarm?: (farm: Farm) => void;
  onOpenBilling?: () => void;
  onOpenTeamSync?: () => void;
  conflictAlertCount?: number;
  counts?: {
    animals: number;
    pregnant: number;
    milking: number;
    pastures?: number;
  };
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  onOpenCreateFarm,
  onEditFarm,
  onOpenBilling,
  onOpenTeamSync,
  conflictAlertCount = 0,
  counts,
  isMobileOpen = false,
  onCloseMobile
}) => {
  const [isFarmOpen, setIsFarmOpen] = useState(false);
  const [showAllModules, setShowAllModules] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncLabel, setLastSyncLabel] = useState<string>(() => {
    const now = new Date();
    return `hoy, ${now.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}`;
  });
  const farmDropdownRef = useRef<HTMLDivElement>(null);

  let farmContext: ReturnType<typeof useFarmContext> | null = null;
  try {
    farmContext = useFarmContext();
  } catch {
    // optional fallback
  }

  const farms: Farm[] = farmContext?.farms || [];
  const selectedFarmId = farmContext?.selectedFarmId || 'all';
  const onSelectFarm = farmContext?.setSelectedFarmId || (() => {});
  const isGlobalView = selectedFarmId === 'all';
  const currentFarm = farms.find((f) => f.id === selectedFarmId);
  const currentRole = farmContext?.currentRole || 'owner';
  const farmProfile = !isGlobalView ? resolveFarmProfileCapabilities(currentFarm) : null;
  const allowFinanceTab = canRoleViewFinances(currentRole);
  const authState = useOptionalAuth();
  const isSuperAdmin = Boolean(authState?.user?.isAdmin);

  useEffect(() => {
    const unsub = syncEngine.subscribeStatus((status, count) => {
      setSyncStatus(status);
      setPendingCount(count);
      if (status === 'idle' && count === 0) {
        const now = new Date();
        setLastSyncLabel(
          `hoy, ${now.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}`
        );
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (farmDropdownRef.current && !farmDropdownRef.current.contains(e.target as Node)) {
        setIsFarmOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFarmOpen(false);
        onCloseMobile?.();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [onCloseMobile]);

  const menuSections: Array<{
    title: string;
    items: Array<{
      id: AppTab;
      label: string;
      icon: React.ComponentType<{ className?: string; strokeWidth?: number | string }>;
      badge?: number;
      description: string;
    }>;
  }> = [
    {
      title: 'OPERACIÓN DEL HATO',
      items: [
        {
          id: 'home' as AppTab,
          label: 'Inicio',
          icon: Home,
          description: 'Resumen diario y tareas en campo',
        },
        {
          id: 'animals' as AppTab,
          label: 'Inventario de ganado',
          icon: PawPrint,
          badge: counts?.animals,
          description: 'Fichas, chapetas, razas y lotes',
        },
        {
          id: 'pastures' as AppTab,
          label: 'Potreros y praderas',
          icon: Sprout,
          badge: counts?.pastures,
          description: 'Aforos, rotaciones y cerca eléctrica',
        },
        ...(showAllModules || !farmProfile || farmProfile.showMilk
          ? [
              {
                id: 'milking' as AppTab,
                label: 'Producción de leche',
                icon: Milk,
                badge: counts?.milking,
                description: 'Ordeños AM/PM y curvas',
              },
            ]
          : []),
        ...(showAllModules || !farmProfile || farmProfile.showBeef
          ? [
              {
                id: 'weights' as AppTab,
                label: 'Pesaje y ceba',
                icon: Scale,
                description: 'Básculas y ganancia diaria (GDP)',
              },
            ]
          : []),
      ],
    },
    {
      title: 'SALUD Y GENÉTICA',
      items: [
        ...(showAllModules || !farmProfile || farmProfile.showBreeding
          ? [
              {
                id: 'reproduction' as AppTab,
                label: 'Reproducción',
                icon: GitBranch,
                badge: counts?.pregnant,
                description: 'Gestación, partos y secado',
              },
            ]
          : []),
        {
          id: 'health',
          label: 'Sanidad y mastitis',
          icon: HeartPulse,
          description: 'Vacunas y períodos de retiro',
        },
        {
          id: 'zootechnician',
          label: 'Zootecnia y curvas',
          icon: Dna,
          description: 'GDP, lactancia y condición corporal',
        },
      ],
    },
    {
      title: 'GESTIÓN',
      items: [
        ...(allowFinanceTab
          ? [
              {
                id: 'finance' as AppTab,
                label: 'Finanzas',
                icon: DollarSign,
                description: 'Costo por litro, costo/kg y margen',
              },
            ]
          : []),
        {
          id: 'inventory',
          label: 'Almacén y genética',
          icon: Package,
          description: 'Insumos, vacunas y pajillas',
        },
        {
          id: 'nutrition',
          label: 'Nutrición y tareas',
          icon: Wheat,
          description: 'Dietas, reservas y personal',
        },
        {
          id: 'calculators',
          label: 'Calculadoras',
          icon: Calculator,
          description: 'Cinta, parto 285d, THI y UGG',
        },
        {
          id: 'compliance',
          label: 'ICA y Movilización',
          icon: FileCheck2,
          description: 'Código SINIGAN y guías GSMI',
        },
        {
          id: 'ecosystem',
          label: 'IoT y Sostenibilidad',
          icon: Leaf,
          description: 'Carbono, NDVI, collares y WA',
        },
        {
          id: 'bulk',
          label: 'Gestión masiva Excel',
          icon: Layers,
          description: 'Importar y exportar lotes',
        },
        {
          id: 'ai',
          label: 'Asistente IA Ganadero',
          icon: Sparkles,
          description: 'Diagnósticos y recomendaciones',
        },
        {
          id: 'backup',
          label: 'Respaldos',
          icon: Database,
          description: 'Copias de seguridad locales',
        },
        ...(isSuperAdmin
          ? [
              {
                id: 'admin' as AppTab,
                label: 'Panel de Admin',
                icon: ShieldCheck,
                description: 'Usuarios, sesiones y auditoría web',
              },
            ]
          : []),
      ],
    },
  ];

  const handleSelect = (id: AppTab) => {
    onSelectTab(id);
    onCloseMobile?.();
  };

  const sidebarContent = (
    <div
      className="flex flex-col h-full text-[#EAF1EC] select-none"
      style={{
        background: 'linear-gradient(180deg, #0F3D36 0%, #0B2F2A 100%)',
      }}
    >
      {/* Top: Brand + Farm Selector */}
      <div className="px-5 pt-5 pb-4 space-y-4 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#EBE2D1] p-1.5 flex items-center justify-center shadow-xs shrink-0">
              <img
                src="/brand/logo/logo.svg"
                alt="MUUMORIA"
                className="w-full h-full object-contain"
              />
            </div>
            <span className="font-brand font-bold text-[#FFFDF9] tracking-[0.14em] text-base">
              MUUMORIA
            </span>
          </div>

          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Cerrar menú"
              className="md:hidden p-1.5 rounded-lg text-[#C9DDD3] hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" strokeWidth={1.6} />
            </button>
          )}
        </div>

        {/* Farm Selector */}
        <div className="relative" ref={farmDropdownRef}>
          <button
            type="button"
            onClick={() => setIsFarmOpen((prev) => !prev)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-white/25 bg-white/[0.04] hover:bg-white/[0.09] transition-colors text-left"
            title="Cambiar de hacienda"
          >
            <span className="text-[13px] font-medium text-[#FFFDF9] truncate pr-2">
              {isGlobalView ? 'Todas las Fincas' : currentFarm?.name || 'Hacienda Principal'}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[#B7CFC4] shrink-0 transition-transform ${
                isFarmOpen ? 'rotate-180' : ''
              }`}
              strokeWidth={1.6}
            />
          </button>

          {isFarmOpen && (
            <div className="absolute left-0 right-0 mt-2 bg-[#FFFDF9] text-[#173B33] rounded-2xl shadow-xl border border-[#E8E0D0] py-2 z-50">
              <div className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#6B7A74]">
                Seleccionar Hacienda
              </div>

              <button
                type="button"
                onClick={() => {
                  onSelectFarm('all');
                  setIsFarmOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2 text-xs text-left hover:bg-[#FAF6EF] transition-colors ${
                  isGlobalView ? 'bg-[#EEF4E3] font-semibold text-[#173B33]' : ''
                }`}
              >
                <div className="flex items-center space-x-2 truncate">
                  <Globe className="w-3.5 h-3.5 text-[#2F5D3A] shrink-0" strokeWidth={1.6} />
                  <span className="truncate">Todas las Fincas</span>
                </div>
                {isGlobalView && <Check className="w-3.5 h-3.5 text-[#2F5D3A] shrink-0" />}
              </button>

              <div className="my-1 border-t border-[#E8E0D0]" />

              <div className="max-h-48 overflow-y-auto">
                {farms.map((farm) => {
                  const active = selectedFarmId === farm.id;
                  return (
                    <div
                      key={farm.id}
                      className={`w-full flex items-center justify-between px-3.5 py-2 text-xs hover:bg-[#FAF6EF] transition-colors ${
                        active ? 'bg-[#EEF4E3] font-semibold text-[#173B33]' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectFarm(farm.id);
                          setIsFarmOpen(false);
                        }}
                        className="flex items-center space-x-2 min-w-0 flex-1 text-left"
                      >
                        <Building2 className="w-3.5 h-3.5 text-[#6B7A74] shrink-0" strokeWidth={1.6} />
                        <span className="truncate">{farm.name}</span>
                      </button>
                      <div className="flex items-center space-x-1.5 shrink-0 ml-2">
                        {active && <Check className="w-3.5 h-3.5 text-[#2F5D3A]" />}
                        {onEditFarm && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsFarmOpen(false);
                              onEditFarm(farm);
                              onCloseMobile?.();
                            }}
                            title={`Editar ${farm.name}`}
                            aria-label={`Editar ${farm.name}`}
                            className="p-1 rounded-md text-[#6B7A74] hover:text-[#C8602F] hover:bg-[#F1EADB]"
                          >
                            <Pencil className="w-3 h-3" strokeWidth={1.7} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {onOpenCreateFarm && (
                <>
                  <div className="my-1 border-t border-[#E8E0D0]" />
                  <button
                    type="button"
                    onClick={() => {
                      setIsFarmOpen(false);
                      onOpenCreateFarm();
                      onCloseMobile?.();
                    }}
                    className="w-full flex items-center space-x-2 px-3.5 py-2 text-xs font-semibold text-[#C8602F] hover:bg-[#FAF6EF] transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
                    <span>Nueva hacienda</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Scrollable Navigation Sections */}
      <nav
        aria-label="Módulos de la finca"
        className="flex-1 overflow-y-auto px-3.5 py-1 space-y-4"
      >
        {menuSections.map((section, idx) => (
          <div
            key={section.title}
            className={idx > 0 ? 'pt-3 border-t border-white/10 space-y-1' : 'space-y-1'}
          >
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8EB0A3]">
              {section.title}
            </p>

            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  title={item.description}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-[14px] transition-colors flex items-center justify-between group ${
                    isActive
                      ? 'bg-[#C5D9A3] text-[#173B33] font-semibold shadow-2xs'
                      : 'text-[#E3ECE7] font-medium hover:bg-white/10 hover:text-[#FFFDF9]'
                  }`}
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                        isActive
                          ? 'text-[#173B33]'
                          : 'text-[#B5CEC3] group-hover:text-[#FFFDF9]'
                      }`}
                      strokeWidth={1.6}
                    />
                    <span className="truncate">{item.label}</span>
                  </div>

                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`ml-2 text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums shrink-0 ${
                        isActive
                          ? 'bg-[#173B33]/12 text-[#173B33]'
                          : 'bg-white/10 text-[#D4E3DC]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
        {farmProfile && (!farmProfile.showMilk || !farmProfile.showBeef || !farmProfile.showBreeding) && (
          <div className="px-3 pt-2">
            <button
              type="button"
              onClick={() => setShowAllModules((v) => !v)}
              className="w-full px-3 py-1.5 rounded-lg border border-white/15 text-[11px] font-medium text-[#C9DDD3] hover:bg-white/10 transition-colors"
            >
              {showAllModules
                ? `Adaptar a ${farmProfile.purposeLabel}`
                : 'Mostrar todos los módulos'}
            </button>
          </div>
        )}
      </nav>

      {/* Bottom Plan, Team, Sync & Online Status */}
      <div className="px-5 py-3.5 border-t border-white/10 text-[11px] space-y-2 shrink-0">
        {onOpenTeamSync && (
          <button
            type="button"
            onClick={() => {
              onOpenTeamSync();
              onCloseMobile?.();
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-white/10 hover:bg-white/15 text-[#F6F1E7] font-semibold transition-colors"
          >
            <span className="flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-[#C5D9A3]" strokeWidth={1.7} />
              <span>Equipo y Códigos</span>
            </span>
            {conflictAlertCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#C8602F] text-[#FFFDF9] tabular-nums">
                {conflictAlertCount}
              </span>
            )}
          </button>
        )}

        {onOpenBilling && (
          <button
            type="button"
            onClick={() => {
              onOpenBilling();
              onCloseMobile?.();
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-white/10 hover:bg-white/15 text-[#F6F1E7] font-semibold transition-colors"
          >
            <span className="flex items-center gap-2">
              <Crown className="w-3.5 h-3.5 text-[#C5D9A3]" strokeWidth={1.7} />
              <span>Planes y Licencia</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#C5D9A3]/20 text-[#C5D9A3]">
              Gratis
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => syncEngine.triggerSync()}
          disabled={syncStatus === 'offline' || syncStatus === 'syncing'}
          className="w-full flex items-center space-x-2 text-[#B8CEC4] hover:text-[#FFFDF9] transition-colors text-left disabled:opacity-70"
          title="Forzar sincronización"
        >
          {syncStatus === 'offline' ? (
            <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" strokeWidth={1.6} />
          ) : (
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#B8CEC4] shrink-0 ${
                syncStatus === 'syncing' ? 'animate-spin text-[#C5D9A3]' : ''
              }`}
              strokeWidth={1.6}
            />
          )}
          <span className="truncate">
            {syncStatus === 'syncing'
              ? 'Sincronizando cambios...'
              : pendingCount > 0
              ? `${pendingCount} cambios pendientes`
              : `Sincronizado ${lastSyncLabel}`}
          </span>
        </button>

        <div className="flex items-center space-x-2 text-[#8EB0A3]">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              syncStatus === 'offline' ? 'bg-amber-400' : 'bg-[#6EE787]'
            }`}
          />
          <span className="truncate">
            {syncStatus === 'offline'
              ? 'Modo offline (guardado local)'
              : 'En línea (operación normal)'}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden md:flex md:w-[268px] lg:w-[280px] shrink-0 h-screen sticky top-0 z-30">
        <div className="w-full h-full">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-[#0B2F2A]/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-[280px] max-w-[85vw] h-full z-10 shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
