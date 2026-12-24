import React, { useState, useEffect, useRef } from 'react';
import {
  Home,
  Search,
  Bell,
  ChevronDown,
  Menu,
  Check,
  Shield,
  Dna,
  Briefcase,
  Stethoscope,
  UserCheck,
  Layers,
  Database,
  Radio,
  Settings2,
  Smartphone,
  Download,
  LogIn,
  User as UserIcon,
  Share2,
  MessageSquareText,
  X
} from 'lucide-react';
import type { Farm } from '../../types/animal';
import type { UserRole } from '../../types/userRole';
import { USER_ROLES } from '../../types/userRole';
import { pwaManager } from '../../pwa';
import { useFarmContext } from '../../context/FarmContext';
import { useOptionalAuth } from '../../context/AuthContext';
import { isNativePlatform } from '../../services/apiConfig';

interface NavbarProps {
  farms?: Farm[];
  selectedFarmId?: string;
  onSelectFarm?: (farmId: string) => void;
  onOpenCreateFarm: () => void;
  onOpenAi: () => void;
  onOpenBackup: () => void;
  onOpenBulk: () => void;
  onOpenMobileTester?: () => void;
  onOpenShare?: () => void;
  onOpenScanner?: () => void;
  onOpenAuth?: () => void;
  onOpenAccount?: () => void;
  currentTab: string;
  currentRole?: UserRole;
  onChangeRole?: (role: UserRole) => void;
  onOpenAlerts?: () => void;
  alertCount?: number;
  onOpenStageConfig?: () => void;
  isSimulatedMobile?: boolean;
  onOpenMobileMenu?: () => void;
  globalSearch?: string;
  onGlobalSearchChange?: (value: string) => void;
  onGlobalSearchSubmit?: () => void;
}

const TAB_BREADCRUMBS: Record<string, string> = {
  home: 'Inicio operativo',
  animals: 'Inventario',
  pastures: 'Potreros y praderas',
  milking: 'Producción de leche',
  weights: 'Pesaje y ceba',
  reproduction: 'Reproducción',
  health: 'Sanidad y mastitis',
  zootechnician: 'Zootecnia y curvas',
  finance: 'Finanzas',
  inventory: 'Almacén y genética',
  nutrition: 'Nutrición y tareas',
  calculators: 'Calculadoras ganaderas',
  compliance: 'ICA / SINIGAN',
  ecosystem: 'IoT y Sostenibilidad',
  admin: 'Panel de administración',
};

export const Navbar: React.FC<NavbarProps> = ({
  farms,
  selectedFarmId,
  onOpenAi,
  onOpenBackup,
  onOpenBulk,
  onOpenMobileTester,
  onOpenShare,
  onOpenScanner,
  onOpenAuth,
  onOpenAccount,
  currentTab,
  currentRole,
  onChangeRole,
  onOpenAlerts,
  alertCount = 0,
  onOpenStageConfig,
  onOpenMobileMenu,
  globalSearch = '',
  onGlobalSearchChange,
  onGlobalSearchSubmit
}) => {
  const isNative = isNativePlatform();
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [canInstallPwa, setCanInstallPwa] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsubscribePwa = pwaManager.subscribe((canInstall) => {
      setCanInstallPwa(canInstall);
    });
    return () => unsubscribePwa();
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setIsAccountMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  let farmContext: ReturnType<typeof useFarmContext> | null = null;
  try {
    farmContext = useFarmContext();
  } catch {
    // optional fallback
  }

  const effectiveFarms = farms || farmContext?.farms || [];
  const effectiveSelectedFarmId = selectedFarmId || farmContext?.selectedFarmId || 'all';
  const effectiveRole = currentRole || farmContext?.currentRole || 'admin';
  const effectiveOnChangeRole = onChangeRole || farmContext?.setCurrentRole || (() => {});

  const authContext = useOptionalAuth();
  const isAuthenticated = authContext?.isAuthenticated || false;
  const authUser = authContext?.user || null;

  const currentFarm = effectiveFarms.find((f) => f.id === effectiveSelectedFarmId);
  const isGlobalView = effectiveSelectedFarmId === 'all';

  const initials = (() => {
    const source = authUser?.fullName || authUser?.email || currentFarm?.name || 'HL';
    const parts = source.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  })();

  const breadcrumbParent = isGlobalView ? 'Todas las haciendas' : 'Mi hacienda';
  const breadcrumbCurrent = TAB_BREADCRUMBS[currentTab] || 'Inventario';

  const handleInstallClick = async () => {
    await pwaManager.triggerInstallPrompt();
  };

  return (
    <header className="bg-[#FAF6EF]/95 backdrop-blur-sm border-b border-[#E8E0D0] sticky top-0 z-20 safe-top">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        {/* Left: Mobile Drawer Button + Breadcrumb */}
        <div className="flex items-center space-x-3 min-w-0">
          {onOpenMobileMenu && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="Abrir menú lateral"
              className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#FFFDF9] border border-[#E8E0D0] text-[#173B33] hover:bg-[#F1EADB] transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" strokeWidth={1.6} />
            </button>
          )}

          {/* Mobile compact logo */}
          <div className="flex md:hidden items-center space-x-2 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-[#EBE2D1] border border-[#E8E0D0] p-1 flex items-center justify-center shrink-0">
              <img
                src="/brand/logo/logo.svg"
                alt="MUUMORIA"
                className="w-full h-full object-contain"
              />
            </div>
          </div>

          <nav aria-label="Ruta actual" className="flex items-center space-x-2 text-[13px] sm:text-[14px] min-w-0">
            <Home className="w-4 h-4 text-[#6B7A74] shrink-0 hidden sm:block" strokeWidth={1.6} />
            <span className="text-[#6B7A74] truncate hidden sm:inline">{breadcrumbParent}</span>
            <span className="text-[#B5B0A4] hidden sm:inline">/</span>
            <span className="font-semibold text-[#173B33] truncate">{breadcrumbCurrent}</span>
          </nav>
        </div>

        {/* Center-Right: Global Search + Notifications + User Avatar */}
        <div className="flex items-center space-x-2.5 sm:space-x-3 shrink-0">
          {/* Global Search Input (Desktop / Tablet) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onGlobalSearchSubmit?.();
            }}
            className="relative hidden sm:block w-52 md:w-64 lg:w-72"
          >
            <Search
              className="w-4 h-4 text-[#6B7A74] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.6}
            />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => onGlobalSearchChange?.(e.target.value)}
              placeholder="Buscar"
              aria-label="Buscar en MUUMORIA"
              className="w-full h-9 pl-9 pr-8 rounded-[10px] bg-[#F4EFE4] border border-[#E8E0D0] text-[13px] text-[#173B33] placeholder-[#6B7A74] focus:bg-[#FFFDF9] focus:border-[#0F3D36] transition-colors"
            />
            {globalSearch && (
              <button
                type="button"
                onClick={() => onGlobalSearchChange?.('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B7A74] hover:text-[#173B33]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          {/* Notification Bell */}
          {onOpenAlerts && (
            <button
              type="button"
              onClick={onOpenAlerts}
              aria-label={`Notificaciones y alertas (${alertCount})`}
              title="Alertas del hato"
              className="relative inline-flex items-center justify-center w-9 h-9 rounded-xl hover:bg-[#F1EADB] text-[#173B33] transition-colors shrink-0"
            >
              <Bell className="w-[18px] h-[18px]" strokeWidth={1.6} />
              {alertCount > 0 && (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#C8602F] ring-2 ring-[#FAF6EF]"
                  aria-hidden="true"
                />
              )}
            </button>
          )}

          {/* User Avatar + Dropdown (Account, Roles & System Tools) */}
          <div className="relative" ref={accountMenuRef}>
            <button
              type="button"
              onClick={() => setIsAccountMenuOpen((prev) => !prev)}
              aria-expanded={isAccountMenuOpen}
              aria-label="Menú de usuario, perfil y herramientas"
              className="flex items-center space-x-1.5 p-1 rounded-full hover:bg-[#F1EADB] transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-[#D7E6BE] border border-[#C5D9A3] text-[#173B33] font-semibold text-xs flex items-center justify-center shrink-0">
                {initials}
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-[#6B7A74] hidden sm:block" strokeWidth={1.6} />
            </button>

            {isAccountMenuOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-[#FFFDF9] rounded-2xl shadow-xl border border-[#E8E0D0] py-2 z-50">
                {/* Account Section */}
                {(onOpenAuth || onOpenAccount) && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      if (isAuthenticated && onOpenAccount) onOpenAccount();
                      else if (onOpenAuth) onOpenAuth();
                    }}
                    className="w-full flex items-center space-x-2.5 px-4 py-2.5 text-xs text-left hover:bg-[#FAF6EF] text-[#173B33] transition-colors"
                  >
                    <div className="w-7 h-7 rounded-lg bg-[#EEF4E3] text-[#2F5D3A] flex items-center justify-center shrink-0">
                      {isAuthenticated ? (
                        <UserIcon className="w-4 h-4" strokeWidth={1.6} />
                      ) : (
                        <LogIn className="w-4 h-4" strokeWidth={1.6} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-[#173B33] truncate">
                        {isAuthenticated ? authUser?.fullName || 'Mi Cuenta y Seguridad' : 'Iniciar Sesión / Registro'}
                      </div>
                      <div className="text-[11px] text-[#6B7A74] truncate">
                        {isAuthenticated ? authUser?.email : 'Sincronización en la nube'}
                      </div>
                    </div>
                  </button>
                )}

                <div className="my-1.5 border-t border-[#E8E0D0]" />

                {/* Role Switcher */}
                <div className="px-4 py-1 text-xs font-medium text-[#6B7A74]">
                  Perfil de trabajo ({USER_ROLES[effectiveRole].shortLabel})
                </div>
                <div className="max-h-44 overflow-y-auto">
                  {(Object.keys(USER_ROLES) as UserRole[]).map((roleKey) => {
                    const r = USER_ROLES[roleKey];
                    const isSelected = effectiveRole === roleKey;
                    return (
                      <button
                        key={roleKey}
                        type="button"
                        onClick={() => {
                          effectiveOnChangeRole(roleKey);
                          setIsAccountMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-4 py-2 text-xs text-left hover:bg-[#FAF6EF] transition-colors ${
                          isSelected ? 'bg-[#EEF4E3] font-medium text-[#173B33]' : 'text-[#173B33]'
                        }`}
                      >
                        <div className="flex items-center space-x-2 min-w-0">
                          {roleKey === 'admin' && <Shield className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />}
                          {roleKey === 'zootechnician' && <Dna className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />}
                          {roleKey === 'investor' && <Briefcase className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />}
                          {roleKey === 'veterinarian' && <Stethoscope className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />}
                          {roleKey === 'worker' && <UserCheck className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />}
                          <span className="truncate">{r.title}</span>
                        </div>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#2F5D3A] shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <div className="my-1.5 border-t border-[#E8E0D0]" />

                {/* Quick System Tools */}
                <div className="px-4 py-1 text-xs font-medium text-[#6B7A74]">
                  Herramientas
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountMenuOpen(false);
                    onOpenAi();
                  }}
                  className="w-full flex items-center space-x-2.5 px-4 py-2 text-xs text-left hover:bg-[#FAF6EF] text-[#173B33]"
                >
                  <MessageSquareText className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
                  <span>Asistente IA ganadero</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountMenuOpen(false);
                    onOpenBulk();
                  }}
                  className="w-full flex items-center space-x-2.5 px-4 py-2 text-xs text-left hover:bg-[#FAF6EF] text-[#173B33]"
                >
                  <Layers className="w-3.5 h-3.5 text-[#6B7A74]" strokeWidth={1.6} />
                  <span>Gestión Masiva Excel</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountMenuOpen(false);
                    onOpenBackup();
                  }}
                  className="w-full flex items-center space-x-2.5 px-4 py-2 text-xs text-left hover:bg-[#FAF6EF] text-[#173B33]"
                >
                  <Database className="w-3.5 h-3.5 text-[#6B7A74]" strokeWidth={1.6} />
                  <span>Copias de Respaldo</span>
                </button>

                {onOpenScanner && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      onOpenScanner();
                    }}
                    className="w-full flex items-center space-x-2.5 px-4 py-2 text-xs text-left hover:bg-[#FAF6EF] text-[#173B33]"
                  >
                    <Radio className="w-3.5 h-3.5 text-[#6B7A74]" strokeWidth={1.6} />
                    <span>Lector Chip RFID / NFC</span>
                  </button>
                )}

                {onOpenStageConfig && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      onOpenStageConfig();
                    }}
                    className="w-full flex items-center space-x-2.5 px-4 py-2 text-xs text-left hover:bg-[#FAF6EF] text-[#173B33]"
                  >
                    <Settings2 className="w-3.5 h-3.5 text-[#6B7A74]" strokeWidth={1.6} />
                    <span>Ciclo de Vida y Transiciones</span>
                  </button>
                )}

                {onOpenMobileTester && !isNative && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      onOpenMobileTester();
                    }}
                    className="w-full flex items-center space-x-2.5 px-4 py-2 text-xs text-left hover:bg-[#FAF6EF] text-[#173B33]"
                  >
                    <Smartphone className="w-3.5 h-3.5 text-[#6B7A74]" strokeWidth={1.6} />
                    <span>Simulador Móvil QA</span>
                  </button>
                )}

                {onOpenShare && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      onOpenShare();
                    }}
                    className="w-full flex items-center space-x-2.5 px-4 py-2 text-xs text-left hover:bg-[#FAF6EF] text-[#173B33]"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#6B7A74]" strokeWidth={1.6} />
                    <span>Compartir y Feedback</span>
                  </button>
                )}

                {canInstallPwa && !isNative && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      handleInstallClick();
                    }}
                    className="w-full flex items-center space-x-2.5 px-4 py-2 text-xs font-semibold text-left bg-[#EEF4E3] hover:bg-[#C9DDA8] text-[#173B33] mt-1"
                  >
                    <Download className="w-3.5 h-3.5 text-[#2F5D3A]" strokeWidth={1.6} />
                    <span>Instalar Aplicación (PWA)</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
