import React, { useState } from 'react';
import { 
  Bell, 
  X, 
  ShieldAlert, 
  AlertTriangle, 
  PauseCircle, 
  Baby, 
  Flame, 
  Dna, 
  ArrowRight, 
  CheckCircle2, 
  Clock, 
  ExternalLink,
  Sprout,
  Package,
  CalendarCheck,
  Milk,
  CloudRain
} from 'lucide-react';
import type { Animal, Farm } from '../../types/animal';
import type { HealthRecord } from '../../types/production';
import type { ReproductionEvent } from '../../types/reproduction';
import type { StageTransitionCandidate } from '../../services/stageTransitionEngine';
import { isNativePlatform } from '../../services/apiConfig';
import {
  disableNativeHerdNotifications,
  enableAndSyncHerdNotifications,
  isNativeNotificationsOptedIn,
} from '../../services/nativeNotifications';

export interface SmartAlertItem {
  id: string;
  category:
    | 'withdrawal'
    | 'dry_off'
    | 'calving'
    | 'heat'
    | 'transition'
    | 'pasture'
    | 'inventory'
    | 'schedule'
    | 'production'
    | 'climate';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  subtitle: string;
  animalTag?: string;
  animalName?: string;
  dateOrDays?: string;
  targetTab?: string;
}

interface SmartAlertsModalProps {
  alerts: SmartAlertItem[];
  onClose: () => void;
  onNavigateTab: (tab: any) => void;
}

export const SmartAlertsModal: React.FC<SmartAlertsModalProps> = ({
  alerts,
  onClose,
  onNavigateTab
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const isNativeApp = isNativePlatform();
  const [nativeNotifEnabled, setNativeNotifEnabled] = useState<boolean>(() =>
    isNativeNotificationsOptedIn()
  );
  const [nativeNotifStatus, setNativeNotifStatus] = useState<string | null>(null);
  const [nativeNotifBusy, setNativeNotifBusy] = useState(false);

  const handleToggleNativeNotif = async () => {
    setNativeNotifBusy(true);
    setNativeNotifStatus(null);
    try {
      if (nativeNotifEnabled) {
        await disableNativeHerdNotifications();
        setNativeNotifEnabled(false);
        setNativeNotifStatus('Avisos locales desactivados.');
      } else {
        const res = await enableAndSyncHerdNotifications(alerts);
        setNativeNotifEnabled(res.enabled);
        setNativeNotifStatus(res.message);
      }
    } finally {
      setNativeNotifBusy(false);
    }
  };

  const filteredAlerts = alerts.filter(a => {
    if (selectedCategory === 'all') return true;
    return a.category === selectedCategory;
  });

  const countCritical = alerts.filter(a => a.severity === 'critical').length;
  const countWarning = alerts.filter(a => a.severity === 'warning').length;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[88vh] animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="bg-[#0F3D36] text-[#FFFDF9] px-5 sm:px-6 py-4 flex items-center justify-between border-b border-[#0B2F2A]">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-[#C5D9A3] relative">
              <Bell className="w-5 h-5" strokeWidth={1.5} />
              {alerts.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#C8602F] text-[10px] font-mono font-medium flex items-center justify-center text-white border border-[#0F3D36]">
                  {alerts.length}
                </span>
              )}
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-medium">Centro de alertas ganaderas</h2>
              <p className="text-xs text-[#D4E3DC]">
                {countCritical > 0
                  ? `${countCritical} alertas críticas de inocuidad o manejo prioritario`
                  : 'Recordatorios automáticos calculados desde tu base local'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-[10px] hover:bg-white/15 text-[#D4E3DC] hover:text-white transition-colors"
          >
            <X className="w-5 h-5" strokeWidth={1.5} />
          </button>
        </div>

        {isNativeApp && (
          <div className="px-4 py-2.5 bg-[#EEF4E3] border-b border-[#C5D9A3] flex items-center justify-between gap-3 text-xs">
            <div className="min-w-0">
              <p className="font-semibold text-[#173B33]">
                Avisos locales en tu celular (7:00 a. m. sin internet)
              </p>
              <p className="text-[11px] text-[#2F5D3A] truncate">
                {nativeNotifStatus ||
                  'Recibe alertas de retiros sanitarios, secado y partos próximos.'}
              </p>
            </div>
            <button
              type="button"
              disabled={nativeNotifBusy}
              onClick={() => void handleToggleNativeNotif()}
              className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 ${
                nativeNotifEnabled
                  ? 'bg-white border border-[#2F5D3A] text-[#173B33] hover:bg-[#FAF6EF]'
                  : 'bg-[#0F3D36] text-[#FFFDF9] hover:bg-[#0B2F2A]'
              }`}
            >
              {nativeNotifBusy ? '...' : nativeNotifEnabled ? 'Desactivar' : 'Activar'}
            </button>
          </div>
        )}

        {/* Filter Pills */}
        <div className="p-3 bg-gray-50 border-b border-gray-200 flex items-center space-x-1.5 overflow-x-auto text-xs font-semibold">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors ${
              selectedCategory === 'all'
                ? 'bg-gray-900 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-200 border border-gray-200'
            }`}
          >
            Todas ({alerts.length})
          </button>

          <button
            onClick={() => setSelectedCategory('withdrawal')}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors flex items-center space-x-1 ${
              selectedCategory === 'withdrawal'
                ? 'bg-rose-600 text-white'
                : 'bg-white text-rose-700 hover:bg-rose-50 border border-rose-200'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Retiros ({alerts.filter(a => a.category === 'withdrawal').length})</span>
          </button>

          <button
            onClick={() => setSelectedCategory('dry_off')}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors flex items-center space-x-1 ${
              selectedCategory === 'dry_off'
                ? 'bg-amber-600 text-white'
                : 'bg-white text-amber-700 hover:bg-amber-50 border border-amber-200'
            }`}
          >
            <PauseCircle className="w-3.5 h-3.5" />
            <span>Secados ({alerts.filter(a => a.category === 'dry_off').length})</span>
          </button>

          <button
            onClick={() => setSelectedCategory('calving')}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors flex items-center space-x-1 ${
              selectedCategory === 'calving'
                ? 'bg-blue-600 text-white'
                : 'bg-white text-blue-700 hover:bg-blue-50 border border-blue-200'
            }`}
          >
            <Baby className="w-3.5 h-3.5" />
            <span>Partos ({alerts.filter(a => a.category === 'calving').length})</span>
          </button>

          <button
            onClick={() => setSelectedCategory('transition')}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors flex items-center space-x-1 ${
              selectedCategory === 'transition'
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-emerald-700 hover:bg-emerald-50 border border-emerald-200'
            }`}
          >
            <Dna className="w-3.5 h-3.5" />
            <span>Etapas ({alerts.filter(a => a.category === 'transition').length})</span>
          </button>

          <button
            onClick={() => setSelectedCategory('pasture')}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors flex items-center space-x-1 ${
              selectedCategory === 'pasture'
                ? 'bg-teal-700 text-white'
                : 'bg-white text-teal-800 hover:bg-teal-50 border border-teal-200'
            }`}
          >
            <Sprout className="w-3.5 h-3.5" />
            <span>Potreros ({alerts.filter(a => a.category === 'pasture').length})</span>
          </button>

          <button
            onClick={() => setSelectedCategory('inventory')}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors flex items-center space-x-1 ${
              selectedCategory === 'inventory'
                ? 'bg-amber-700 text-white'
                : 'bg-white text-amber-800 hover:bg-amber-50 border border-amber-200'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Almacén ({alerts.filter(a => a.category === 'inventory').length})</span>
          </button>

          <button
            onClick={() => setSelectedCategory('schedule')}
            className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-colors flex items-center space-x-1 ${
              selectedCategory === 'schedule'
                ? 'bg-indigo-700 text-white'
                : 'bg-white text-indigo-800 hover:bg-indigo-50 border border-indigo-200'
            }`}
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>Calendario ({alerts.filter(a => a.category === 'schedule').length})</span>
          </button>
        </div>

        {/* Alerts List */}
        <div className="p-4 overflow-y-auto flex-1 space-y-2.5">
          {filteredAlerts.length === 0 ? (
            <div className="py-12 text-center text-gray-400">
              <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-[#173B33]">Hato al día</p>
              <p className="text-xs text-gray-500 mt-1">
                No hay alertas activas de retiro farmacológico, secado urgente ni partos atrasados en este momento.
              </p>
            </div>
          ) : (
            filteredAlerts.map(alert => {
              const isCritical = alert.severity === 'critical';
              const isWarning = alert.severity === 'warning';

              return (
                <div
                  key={alert.id}
                  className={`p-3.5 rounded-2xl border transition-colors flex items-start justify-between gap-3 ${
                    isCritical
                      ? 'bg-rose-50/80 border-rose-200 text-rose-950'
                      : isWarning
                      ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                      : 'bg-gray-50 border-gray-200 text-gray-800'
                  }`}
                >
                  <div className="flex items-start space-x-3">
                    <div className="mt-0.5 shrink-0">
                      {alert.category === 'withdrawal' && <ShieldAlert className="w-5 h-5 text-rose-600" />}
                      {alert.category === 'dry_off' && <PauseCircle className="w-5 h-5 text-amber-600" />}
                      {alert.category === 'calving' && <Baby className="w-5 h-5 text-blue-600" />}
                      {alert.category === 'heat' && <Flame className="w-5 h-5 text-rose-500" />}
                      {alert.category === 'transition' && <Dna className="w-5 h-5 text-emerald-600" />}
                      {alert.category === 'pasture' && <Sprout className="w-5 h-5 text-teal-700" />}
                      {alert.category === 'inventory' && <Package className="w-5 h-5 text-amber-700" />}
                      {alert.category === 'schedule' && <CalendarCheck className="w-5 h-5 text-indigo-700" />}
                      {alert.category === 'production' && <Milk className="w-5 h-5 text-rose-600" />}
                      {alert.category === 'climate' && <CloudRain className="w-5 h-5 text-sky-600" />}
                    </div>

                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-xs sm:text-sm">{alert.title}</span>
                        {alert.animalTag && (
                          <span className="px-1.5 py-0.5 rounded bg-white text-gray-900 border border-gray-300 font-mono text-[10px] font-bold">
                            {alert.animalTag}
                          </span>
                        )}
                      </div>
                      <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{alert.subtitle}</p>
                      {alert.dateOrDays && (
                        <div className="text-[11px] font-semibold opacity-75 mt-1 flex items-center">
                          <Clock className="w-3 h-3 mr-1" />
                          {alert.dateOrDays}
                        </div>
                      )}
                    </div>
                  </div>

                  {alert.targetTab && (
                    <button
                      onClick={() => {
                        onClose();
                        onNavigateTab(alert.targetTab);
                      }}
                      className="px-2.5 py-1 text-xs font-bold rounded-lg bg-white border shadow-2xs hover:bg-gray-100 transition-colors shrink-0 flex items-center space-x-1"
                    >
                      <span>Ver</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="bg-gray-50 px-5 py-3 border-t border-gray-200 flex items-center justify-between text-xs text-gray-500">
          <span>Sincronizado automáticamente sin requerir internet</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 font-bold text-gray-700 bg-white border border-gray-300 rounded-xl hover:bg-gray-100"
          >
            Cerrar
          </button>
        </div>

      </div>
    </div>
  );
};
