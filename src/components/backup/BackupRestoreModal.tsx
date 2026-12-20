import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Database, 
  Download, 
  Upload, 
  CheckCircle2, 
  Clock, 
  ShieldCheck, 
  HardDrive
} from 'lucide-react';
import {
  createFullBackup,
  downloadBackupFile,
  restoreFromBackup,
  getAutoBackupConfig,
  saveAutoBackupConfig,
  runAutoBackupIfDue,
  listStoredAutoBackupIds,
  downloadStoredBackup,
  restoreStoredBackup,
  AUTO_BACKUP_RETENTION_LIMIT,
} from '../../db/backup';
import { db } from '../../db';
import { useFarmContext } from '../../context/FarmContext';
import type { BackupMetadata } from '../../types/sync';

interface BackupRestoreModalProps {
  onClose: () => void;
  onRestored: () => void;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  onClose,
  onRestored
}) => {
  const [backups, setBackups] = useState<BackupMetadata[]>([]);
  const [storedIds, setStoredIds] = useState<Set<string>>(new Set());
  const [intervalHours, setIntervalHours] = useState<number>(0);
  const [lastAutoTs, setLastAutoTs] = useState<number | undefined>(undefined);
  const [isExporting, setIsExporting] = useState(false);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  let currentRole = 'owner';
  let farmName = 'Hacienda';
  try {
    const fc = useFarmContext();
    currentRole = fc.currentRole;
    farmName = fc.currentFarm?.name || 'Hacienda';
  } catch {
    // optional fallback
  }
  const canRestore = currentRole === 'owner' || currentRole === 'admin';

  const refreshBackups = async () => {
    const [list, stored, cfg] = await Promise.all([
      db.backups.reverse().toArray(),
      listStoredAutoBackupIds(),
      getAutoBackupConfig(),
    ]);
    setBackups(list);
    setStoredIds(stored);
    setIntervalHours(cfg.intervalHours);
    setLastAutoTs(cfg.lastBackupTimestamp);
  };

  useEffect(() => {
    refreshBackups();
  }, []);

  const handleIntervalChange = async (hours: number) => {
    await saveAutoBackupConfig(hours);
    setIntervalHours(hours);
    if (hours > 0) {
      const created = await runAutoBackupIfDue(farmName);
      if (created) {
        setStatusMessage(`Copia automática activada (cada ${hours}h) y primera instantánea guardada.`);
      } else {
        setStatusMessage(`Programación automática actualizada: cada ${hours} horas.`);
      }
    } else {
      setStatusMessage('Copias automáticas desactivadas.');
    }
    await refreshBackups();
  };

  const handleCreateAndDownload = async () => {
    setIsExporting(true);
    try {
      const blob = await createFullBackup(
        `Respaldo manual (${farmName})`,
        backupPassphrase.trim() || undefined
      );
      downloadBackupFile(blob, farmName);
      setStatusMessage(
        backupPassphrase.trim()
          ? 'Respaldo cifrado (AES-256-GCM) descargado correctamente.'
          : 'Respaldo generado y descargado correctamente en tu equipo.'
      );
      setBackupPassphrase('');
      await refreshBackups();
    } catch (err: any) {
      setStatusMessage('Error generando el respaldo: ' + err.message);
    } finally {
      setIsExporting(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canRestore) {
      setStatusMessage('Solo Propietario o Administrador pueden restaurar respaldos.');
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    if (!confirm('¿Estás seguro de restaurar este respaldo? Reemplazará los datos actuales por los contenidos en la copia.')) {
      return;
    }

    const res = await restoreFromBackup(file, restorePassphrase.trim() || undefined);
    setStatusMessage(res.message);
    if (res.success) {
      setRestorePassphrase('');
      setTimeout(() => {
        onRestored();
        onClose();
      }, 1200);
    }
  };

  const handleRestoreLocalSnapshot = async (backupId: string) => {
    if (!canRestore) {
      setStatusMessage('Solo Propietario o Administrador pueden restaurar respaldos.');
      return;
    }
    if (!confirm('¿Restaurar esta copia automática local? Reemplazará los datos actuales.')) {
      return;
    }
    const res = await restoreStoredBackup(backupId);
    setStatusMessage(res.message);
    if (res.success) {
      setTimeout(() => {
        onRestored();
        onClose();
      }, 1200);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900">Guardado Automático y Respaldos</h2>
              <p className="text-xs text-gray-500">Garantía de cero pérdida de datos en campo o escritorio</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1 rounded-xl text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 text-xs">
          
          {statusMessage && (
            <div className="p-3 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl font-medium flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* Autosave Banner */}
          <div className="p-4 bg-emerald-50/60 rounded-2xl border border-emerald-200/80 flex items-start space-x-3">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-emerald-900">Guardado Local Activo (Zero-Data-Loss)</h3>
              <p className="text-emerald-700 mt-0.5 leading-relaxed">
                Cada pesaje, ordeño, nacimiento o dosis se persiste al instante en el motor IndexedDB transaccional de tu dispositivo. No dependes de conexión a Internet para que tus datos queden asegurados.
              </p>
            </div>
          </div>

          {/* Auto-backup Schedule Card (TASK-165) */}
          <div className="p-4 bg-[#FAF6EF] rounded-2xl border border-[#E8E0D0] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0F3D36]" />
                <span className="font-bold text-[#173B33]">Programación de Copias Automáticas</span>
              </div>
              <span className="text-[10px] font-semibold text-[#6B7A74]">
                Retención: últimas {AUTO_BACKUP_RETENTION_LIMIT} copias
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Desactivado', hours: 0 },
                { label: 'Cada 24 horas', hours: 24 },
                { label: 'Cada 7 días', hours: 168 },
              ].map(opt => (
                <button
                  key={opt.hours}
                  type="button"
                  onClick={() => handleIntervalChange(opt.hours)}
                  className={`px-2.5 py-2 rounded-xl font-semibold border transition-colors ${
                    intervalHours === opt.hours
                      ? 'bg-[#0F3D36] text-white border-[#0F3D36]'
                      : 'bg-white text-[#173B33] border-[#E8E0D0] hover:bg-gray-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {lastAutoTs && (
              <p className="text-[11px] text-[#2F5D3A] font-medium">
                Última copia automática local: {new Date(lastAutoTs).toLocaleString('es-CO')}
              </p>
            )}
          </div>

          {/* Action Boxes */}
          <div className="grid grid-cols-2 gap-3">
            
            {/* Export Button */}
            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 flex flex-col justify-between space-y-3">
              <div>
                <span className="font-bold text-gray-900 block">Exportar Copia (.backup)</span>
                <span className="text-gray-500 text-[11px] block mt-0.5">
                  Guarda un archivo completo con animales, pesajes y finanzas en tu disco o USB.
                </span>
              </div>
              <input
                type="password"
                value={backupPassphrase}
                onChange={(e) => setBackupPassphrase(e.target.value)}
                placeholder="Contraseña opcional (cifrado AES-256)"
                className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-[11px]"
              />
              <button
                onClick={handleCreateAndDownload}
                disabled={isExporting}
                className="w-full inline-flex items-center justify-center px-3 py-2 font-bold rounded-xl bg-ranch-600 hover:bg-ranch-700 text-white shadow-xs transition-colors"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                {isExporting ? 'Generando...' : 'Descargar Backup'}
              </button>
            </div>

            {/* Restore Button */}
            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 flex flex-col justify-between space-y-3">
              <div>
                <span className="font-bold text-gray-900 block">Restaurar Copia</span>
                <span className="text-gray-500 text-[11px] block mt-0.5">
                  Recupera tu hato completo desde un archivo previamente exportado.
                </span>
              </div>
              <input 
                ref={fileInputRef}
                type="file"
                accept=".backup,.json"
                className="hidden"
                onChange={handleRestoreFile}
              />
              <input
                type="password"
                value={restorePassphrase}
                onChange={(e) => setRestorePassphrase(e.target.value)}
                placeholder="Contraseña (solo si está cifrado)"
                className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-[11px]"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={!canRestore}
                title={canRestore ? 'Cargar respaldo' : 'Solo Propietario o Administrador'}
                className="w-full inline-flex items-center justify-center px-3 py-2 font-bold rounded-xl bg-white hover:bg-gray-100 disabled:opacity-50 text-gray-800 border border-gray-300 shadow-2xs transition-colors"
              >
                <Upload className="w-3.5 h-3.5 mr-1.5 text-gray-600" />
                {canRestore ? 'Cargar Archivo' : 'Solo Admin / Dueño'}
              </button>
            </div>

          </div>

          {/* Backups History */}
          <div>
            <span className="font-bold text-gray-900 block mb-2">Historial de Respaldos Recientes</span>
            {backups.length === 0 ? (
              <p className="text-gray-400 italic">No has generado respaldos manuales todavía.</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {backups.map(b => (
                  <div key={b.id} className="p-2.5 bg-gray-50 rounded-xl border border-gray-100 flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <HardDrive className="w-3.5 h-3.5 text-gray-400" />
                      <div>
                        <span className="font-bold text-gray-800">{new Date(b.timestamp).toLocaleString()}</span>
                        <span className="text-[10px] text-gray-400 block">{b.description}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-gray-600 text-[11px]">
                        {b.animalCount} cab. ({(b.fileSizeBytes / 1024).toFixed(1)} KB)
                      </span>
                      {storedIds.has(b.id) && (
                        <>
                          <button
                            type="button"
                            onClick={() => downloadStoredBackup(b.id, farmName)}
                            className="px-2 py-1 rounded-lg bg-white border border-gray-200 text-[10px] font-bold text-gray-700 hover:bg-gray-100"
                          >
                            Descargar
                          </button>
                          {canRestore && (
                            <button
                              type="button"
                              onClick={() => handleRestoreLocalSnapshot(b.id)}
                              className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
                            >
                              Restaurar
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-gray-50 border-t border-gray-100 flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 font-semibold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
          >
            Cerrar
          </button>
        </div>

      </div>
    </div>
  );
};
