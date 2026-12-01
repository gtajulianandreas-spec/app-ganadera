import React, { useState } from 'react';
import { WifiOff, RefreshCw, ShieldAlert, Download, X, CreditCard } from 'lucide-react';
import { useEntitlement } from '../../context/EntitlementContext';

interface OfflineLicenseReminderModalProps {
  onClose: () => void;
  onOpenPricing: () => void;
  onOpenBackup: () => void;
}

export const OfflineLicenseReminderModal: React.FC<OfflineLicenseReminderModalProps> = ({
  onClose,
  onOpenPricing,
  onOpenBackup,
}) => {
  const {
    entitlement,
    clockTampered,
    refreshCatalogAndEntitlement,
    catalog,
  } = useEntitlement();
  const [checking, setChecking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const isInherited = Boolean(entitlement?.inheritedFromOwner);
  const ownerName = entitlement?.farmOwnerName || 'el propietario de la finca';

  const handleRetryVerify = async () => {
    setChecking(true);
    setStatusMsg(null);
    try {
      await refreshCatalogAndEntitlement();
      setStatusMsg(
        navigator.onLine
          ? 'Verificación completada. Si tu licencia está activa ya puedes editar normalmente.'
          : 'El dispositivo sigue sin conexión a internet.'
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0B2F2A]/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Verificación de licencia en modo solo lectura"
        className="bg-[#FFFDF9] rounded-2xl max-w-md w-full shadow-2xl border border-[#E8E0D0] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#E8E0D0] bg-[#FAF6EF] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FBE4DF] text-[#9B3321] flex items-center justify-center">
              {clockTampered ? <ShieldAlert className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#173B33]">Modo solo lectura activo</h3>
              <p className="text-[11px] text-[#6B7A74]">
                Tus registros están seguros y disponibles para consultar o exportar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar recordatorio de licencia"
            className="p-1.5 rounded-xl text-[#6B7A74] hover:text-[#173B33] hover:bg-[#F1EADB]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-[#35453E] leading-relaxed">
          {clockTampered ? (
            <p>
              Detectamos un cambio hacia atrás en el reloj del dispositivo. Conéctate a internet para
              sincronizar la hora oficial y validar tu licencia.
            </p>
          ) : isInherited ? (
            <p>
              Esta finca pertenece a <strong>{ownerName}</strong>. Su licencia está pendiente de
              verificación o renovación, por lo que no necesitas pagar otra suscripción: avísale para
              restablecer el acceso de escritura.
            </p>
          ) : (
            <p>
              Han transcurrido más de <strong>{catalog.config.offlineGraceDays} días</strong> sin
              verificar conexión o tu suscripción requiere renovación. Conéctate a internet para validar
              tu licencia y volver a registrar cambios.
            </p>
          )}

          <div className="rounded-xl bg-[#EEF4E3] border border-[#D5E4BD] p-3 text-[#173B33] text-[11px]">
            <strong>Garantía de datos:</strong> Siempre puedes consultar todo tu hato, ver reportes y
            descargar copias de respaldo o Excel incluso en modo solo lectura.
          </div>

          {statusMsg && (
            <div className="rounded-xl bg-[#FAF6EF] border border-[#E8E0D0] p-3 text-[11px] font-semibold text-[#173B33]">
              {statusMsg}
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleRetryVerify()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0F3D36] hover:bg-[#0B2F2A] text-[#FFFDF9] font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              Conectar y verificar licencia ahora
            </button>

            {!isInherited && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPricing();
                }}
                className="w-full py-2 px-4 rounded-xl bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] font-bold text-xs flex items-center justify-center gap-2"
              >
                <CreditCard className="w-4 h-4" />
                Ver planes y estado de licencia
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBackup();
              }}
              className="w-full py-2 px-4 rounded-xl border border-[#E8E0D0] bg-[#FAF6EF] hover:bg-[#F1EADB] text-[#173B33] font-semibold text-xs flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Exportar copia de respaldo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
