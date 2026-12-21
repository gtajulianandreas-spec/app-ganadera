import React, { useState, useEffect, useRef } from 'react';
import { X, Radio, Camera, Cpu, Search, CheckCircle, AlertCircle, RefreshCw } from 'lucide-react';
import type { Animal } from '../../types/animal';
import { playBeep } from '../../utils/sound';

interface UniversalChipScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  animals: Animal[];
  onSelectAnimal?: (animal: Animal) => void;
  onScannedCode?: (code: string) => void;
  title?: string;
}

export const UniversalChipScannerModal: React.FC<UniversalChipScannerModalProps> = ({
  isOpen,
  onClose,
  animals,
  onSelectAnimal,
  onScannedCode,
  title = 'Lector Universal de Chips & Chapetas'
}) => {
  const [activeTab, setActiveTab] = useState<'nfc' | 'camera' | 'manual'>('nfc');
  const [nfcSupported, setNfcSupported] = useState<boolean>(false);
  const [nfcReading, setNfcReading] = useState<boolean>(false);
  const [nfcError, setNfcError] = useState<string | null>(null);

  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [scannedResult, setScannedResult] = useState<string | null>(null);
  const [matchedAnimal, setMatchedAnimal] = useState<Animal | null>(null);
  const [manualCode, setManualCode] = useState<string>('');



  // Check NFC capability
  useEffect(() => {
    if (typeof window !== 'undefined' && 'NDEFReader' in window) {
      setNfcSupported(true);
    } else {
      setNfcSupported(false);
    }
  }, []);

  // Process detected code
  const handleCodeFound = (code: string) => {
    const cleanCode = code.trim();
    if (!cleanCode) return;

    playBeep();
    setScannedResult(cleanCode);

    // Look for matching animal by electronicId or earTagCode
    const found = animals.find(
      a =>
        (a.electronicId && a.electronicId.toLowerCase() === cleanCode.toLowerCase()) ||
        (a.earTagCode && a.earTagCode.toLowerCase() === cleanCode.toLowerCase())
    );

    setMatchedAnimal(found || null);

    if (onScannedCode) {
      onScannedCode(cleanCode);
    }
  };

  // Web NFC Scan Controller
  const startNfcScan = async () => {
    setNfcError(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const NDEF = (window as any).NDEFReader;
      if (!NDEF) {
        setNfcError('NDEFReader no disponible');
        return;
      }
      const ndef = new NDEF();
      await ndef.scan();
      setNfcReading(true);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ndef.onreading = (event: any) => {
        let tagId = event.serialNumber || '';
        if (!tagId && event.message?.records?.length > 0) {
          const record = event.message.records[0];
          if (record.text) {
            tagId = record.text();
          }
        }
        if (tagId) {
          handleCodeFound(tagId);
        }
      };

      ndef.onreadingerror = () => {
        setNfcError('Error al leer el transpondedor RFID/NFC. Acerque el chip más firme.');
      };
    } catch (err: unknown) {
      setNfcReading(false);
      const e = err as Error;
      setNfcError(e.message || 'No se pudo iniciar el sensor NFC. Verifique los permisos del navegador.');
    }
  };

  // Camera Barcode / QR Scanner Controller
  useEffect(() => {
    if (!isOpen || activeTab !== 'camera') {
      stopCamera();
      return;
    }

    let isScanning = true;
    let scanInterval: NodeJS.Timeout | null = null;

    async function initCamera() {
      setCameraError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraActive(true);

          // Native BarcodeDetector if available in Chrome/Android
          if ('BarcodeDetector' in window) {
            // @ts-expect-error BarcodeDetector Web API
            const detector = new window.BarcodeDetector({
              formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'data_matrix']
            });

            scanInterval = setInterval(async () => {
              if (!isScanning || !videoRef.current || videoRef.current.readyState < 2) return;
              try {
                const barcodes = await detector.detect(videoRef.current);
                if (barcodes.length > 0) {
                  const raw = barcodes[0].rawValue;
                  if (raw && isScanning) {
                    isScanning = false;
                    handleCodeFound(raw);
                  }
                }
              } catch {
                // Ignore per-frame detection hiccups
              }
            }, 300);
          }
        }
      } catch (err: unknown) {
        const e = err as Error;
        setCameraError('No se pudo acceder a la cámara trasera: ' + (e.message || 'Permiso denegado'));
        setCameraActive(false);
      }
    }

    initCamera();

    return () => {
      isScanning = false;
      if (scanInterval) clearInterval(scanInterval);
      stopCamera();
    };
  }, [isOpen, activeTab]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  // Cleanup on close
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setScannedResult(null);
      setMatchedAnimal(null);
      setNfcReading(false);
      setNfcError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-gray-100 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-[#0F3D36] text-[#FFFDF9] flex items-center justify-between border-b border-[#0B2F2A]">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/15">
              <Radio className="w-5 h-5 text-[#C5D9A3]" strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="font-display font-medium text-lg">{title}</h3>
              <p className="text-xs text-[#D4E3DC]">RFID ISO 11784/85 · NFC · Chapetas con código</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-[#D4E3DC] hover:text-white rounded-[10px] hover:bg-white/15 transition-colors"
          >
            <X className="w-5 h-5" strokeWidth={1.5} />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-[#E8E0D0] bg-[#FAF6EF] p-1.5 gap-1.5">
          <button
            onClick={() => setActiveTab('nfc')}
            className={`flex-1 py-2 text-xs font-medium rounded-[10px] flex items-center justify-center space-x-1.5 transition-colors ${
              activeTab === 'nfc'
                ? 'bg-[#FFFDF9] text-[#173B33] border border-[#E8E0D0]'
                : 'text-[#6B7A74] hover:text-[#173B33]'
            }`}
          >
            <Cpu className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            <span>Chip RFID / NFC</span>
          </button>
          <button
            onClick={() => setActiveTab('camera')}
            className={`flex-1 py-2 text-xs font-medium rounded-[10px] flex items-center justify-center space-x-1.5 transition-colors ${
              activeTab === 'camera'
                ? 'bg-[#FFFDF9] text-[#173B33] border border-[#E8E0D0]'
                : 'text-[#6B7A74] hover:text-[#173B33]'
            }`}
          >
            <Camera className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            <span>Cámara / QR</span>
          </button>
          <button
            onClick={() => setActiveTab('manual')}
            className={`flex-1 py-2 text-xs font-medium rounded-[10px] flex items-center justify-center space-x-1.5 transition-colors ${
              activeTab === 'manual'
                ? 'bg-[#FFFDF9] text-[#173B33] border border-[#E8E0D0]'
                : 'text-[#6B7A74] hover:text-[#173B33]'
            }`}
          >
            <Search className="w-4 h-4 text-[#6B7A74]" strokeWidth={1.5} />
            <span>Bastón / Entrada</span>
          </button>
        </div>

        {/* Main Body */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          
          {/* TAB 1: NFC / RFID */}
          {activeTab === 'nfc' && (
            <div className="text-center py-4 space-y-4">
              <div className="relative mx-auto w-28 h-28 rounded-full bg-[#EEF4E3] border border-[#C9DDA8] flex items-center justify-center">
                <Radio className={`w-12 h-12 ${nfcReading ? 'text-[#0F3D36]' : 'text-[#6B7A74]'}`} strokeWidth={1.5} />
              </div>

              <div>
                <h4 className="font-medium text-[#173B33] text-base">
                  {nfcReading ? 'Buscando chapeta o transpondedor' : 'Lector de chip activo'}
                </h4>
                <p className="text-xs text-[#6B7A74] mt-1 max-w-xs mx-auto">
                  Acerca la parte trasera de tu teléfono a la chapeta electrónica o bolo ruminal del animal.
                </p>
              </div>

              {nfcSupported ? (
                <div className="pt-2">
                  {!nfcReading ? (
                    <button
                      onClick={startNfcScan}
                      className="px-5 py-2.5 bg-[#0F3D36] hover:bg-[#164C43] text-[#FFFDF9] font-medium text-xs rounded-[10px] transition-colors flex items-center space-x-2 mx-auto"
                    >
                      <Radio className="w-4 h-4" strokeWidth={1.5} />
                      <span>Activar sensor NFC de campo</span>
                    </button>
                  ) : (
                    <div className="inline-flex items-center space-x-2 bg-emerald-100 text-emerald-800 text-xs px-3 py-1.5 rounded-full font-semibold">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Sensor listo: Toque el chapeta</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-amber-50 border border-amber-200 p-3 rounded-2xl text-left text-xs text-amber-800 space-y-1">
                  <div className="font-bold flex items-center space-x-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>NFC Web no detectado en este dispositivo</span>
                  </div>
                  <p className="text-[11px] text-amber-700 leading-relaxed">
                    La lectura directa con el teléfono funciona en <strong>Google Chrome para Android</strong>. Si está usando una PC o iPhone, use la pestaña <strong>"Cámara / QR"</strong> o <strong>"Bastón / Entrada"</strong> para leer bastones Bluetooth Allflex/Gallagher.
                  </p>
                </div>
              )}

              {nfcError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl text-left">
                  {nfcError}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CAMERA / QR / BARCODE */}
          {activeTab === 'camera' && (
            <div className="space-y-3">
              <div className="relative aspect-video bg-black rounded-2xl overflow-hidden shadow-inner flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                
                {/* Visual Viewfinder Reticle */}
                {cameraActive && (
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="w-48 h-28 border-2 border-emerald-400/80 rounded-2xl bg-emerald-500/10 flex items-center justify-center relative">
                      <div className="w-full h-0.5 bg-red-500/80 absolute"></div>
                      <span className="text-[10px] text-white/90 bg-black/60 px-2 py-0.5 rounded font-mono mt-20">
                        Alinee código de chapeta
                      </span>
                    </div>
                  </div>
                )}

                {cameraError && (
                  <div className="p-4 text-center text-rose-200 text-xs max-w-xs">
                    <AlertCircle className="w-6 h-6 mx-auto mb-1 text-rose-400" />
                    {cameraError}
                  </div>
                )}
              </div>
              <p className="text-[11px] text-gray-500 text-center">
                Permite leer chapetas visuales con códigos 1D (Code 128, Code 39) y 2D (QR o DataMatrix).
              </p>
            </div>
          )}

          {/* TAB 3: BASTÓN BLUETOOTH / MANUAL SIMULATOR */}
          {activeTab === 'manual' && (
            <div className="space-y-4">
              <div className="bg-[#FAF6EF] border border-[#E8E0D0] p-4 rounded-2xl">
                <label className="block text-xs font-medium text-[#173B33] mb-1.5">
                  Entrada de bastón RFID o teclado emulado
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualCode}
                    onChange={e => setManualCode(e.target.value)}
                    placeholder="Ej. 982000412895671 o HLP-101"
                    className="flex-1 px-3 py-2 bg-[#FFFDF9] border border-[#E8E0D0] rounded-[10px] text-xs font-mono focus:ring-2 focus:ring-[#0F3D36]/30 focus:outline-none"
                    onKeyDown={e => {
                      if (e.key === 'Enter') handleCodeFound(manualCode);
                    }}
                  />
                  <button
                    onClick={() => handleCodeFound(manualCode)}
                    disabled={!manualCode.trim()}
                    className="px-4 py-2 bg-[#0F3D36] hover:bg-[#164C43] disabled:opacity-50 text-[#FFFDF9] font-medium text-xs rounded-[10px] transition-colors"
                  >
                    Ingresar
                  </button>
                </div>
                <p className="text-[11px] text-[#6B7A74] mt-1.5">
                  Los bastones de lectura (Allflex, Gallagher, Tru-Test) transmiten el código de 15 dígitos automáticamente al apuntar este campo.
                </p>
              </div>

              {/* Quick simulation buttons with real animals from the herd */}
              <div>
                <span className="text-xs font-medium text-[#6B7A74] block mb-2">
                  Chips rápidos en este hato
                </span>
                <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
                  {animals.slice(0, 6).map(animal => (
                    <button
                      key={animal.id}
                      onClick={() => handleCodeFound(animal.electronicId || animal.earTagCode)}
                      className="p-2 text-left bg-[#FAF6EF] hover:bg-[#EEF4E3] border border-[#E8E0D0] hover:border-[#0F3D36]/40 rounded-[10px] transition-colors text-xs"
                    >
                      <div className="font-medium text-[#173B33] truncate">{animal.name || animal.earTagCode}</div>
                      <div className="text-[11px] font-mono text-[#6B7A74] truncate tabular-nums">
                        {animal.electronicId || animal.earTagCode}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* DETECTION RESULT CARD */}
          {scannedResult && (
            <div className="bg-[#EEF4E3] border border-[#C9DDA8] p-4 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-[#173B33]">
                  <CheckCircle className="w-4 h-4 text-[#2F5D3A]" strokeWidth={1.5} />
                  <span className="text-xs font-medium">Código leído</span>
                </div>
                <span className="text-xs font-mono font-medium bg-[#FFFDF9] border border-[#C9DDA8] text-[#173B33] px-2 py-0.5 rounded-md tabular-nums">
                  {scannedResult}
                </span>
              </div>

              {matchedAnimal ? (
                <div className="bg-[#FFFDF9] p-3 rounded-xl border border-[#C9DDA8] flex items-center justify-between">
                  <div>
                    <h5 className="font-medium text-[#173B33] text-sm">{matchedAnimal.name || 'Animal'} ({matchedAnimal.earTagCode})</h5>
                    <p className="text-[11px] text-gray-500">
                      Raza: {matchedAnimal.breedComposition?.[0]?.breedName || 'Bovino'} • Peso: {matchedAnimal.currentWeightKg || 'N/R'} kg
                    </p>
                  </div>
                  {onSelectAnimal && (
                    <button
                      onClick={() => {
                        onSelectAnimal(matchedAnimal);
                        onClose();
                      }}
                      className="px-3 py-1.5 bg-ranch-600 hover:bg-ranch-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors"
                    >
                      Ver Ficha
                    </button>
                  )}
                </div>
              ) : (
                <div className="bg-amber-50 p-2.5 rounded-xl border border-amber-200 text-xs text-amber-800 flex items-center justify-between">
                  <span>Código no asignado a ningún animal activo.</span>
                  {onScannedCode && (
                    <button
                      onClick={() => {
                        onScannedCode(scannedResult);
                        onClose();
                      }}
                      className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] rounded-lg transition-colors"
                    >
                      Asignar Este Código
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="p-3 bg-gray-50 border-t border-gray-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-800 rounded-xl transition-colors"
          >
            Cerrar Lector
          </button>
        </div>
      </div>
    </div>
  );
};
