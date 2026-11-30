import React, { useState } from 'react';
import { 
  Sparkles, 
  Smartphone, 
  ShieldCheck, 
  WifiOff, 
  CheckCircle2, 
  Play, 
  Layers, 
  X,
  Download,
  Cloud,
  LogIn
} from 'lucide-react';
import { pwaManager } from '../../pwa';

interface WelcomePilotModalProps {
  isAuthenticated?: boolean;
  onClose: () => void;
  onStartDemo: () => void;
  onStartClean: () => void;
  onOpenAuth?: () => void;
}

export const WelcomePilotModal: React.FC<WelcomePilotModalProps> = ({
  isAuthenticated = false,
  onClose,
  onStartDemo,
  onStartClean,
  onOpenAuth
}) => {
  const [dontShowAgain, setDontShowAgain] = useState(true);

  const handleFinish = (action: 'demo' | 'clean') => {
    if (dontShowAgain) {
      localStorage.setItem('has_seen_pilot_welcome', 'true');
    }
    if (action === 'demo') {
      onStartDemo();
    } else {
      onStartClean();
    }
    onClose();
  };

  const handleInstallClick = async () => {
    await pwaManager.triggerInstallPrompt();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#FFFDF9] rounded-[24px] max-w-lg w-full shadow-2xl border border-[#E8E0D0] overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-200">
        
        {/* Hero Header */}
        <div
          className="text-[#FFFDF9] p-6 text-center relative overflow-hidden"
          style={{ background: 'linear-gradient(180deg, #0F3D36 0%, #0B2F2A 100%)' }}
        >
          <div className="w-20 h-20 mx-auto mb-3 rounded-2xl bg-[#EBE2D1] p-2.5 flex items-center justify-center shadow-md">
            <img
              src="/brand/logo/logo.svg"
              alt="MUUMORIA"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-[#F8F2DC]/15 text-[#F8F2DC] text-[11px] font-bold border border-[#F8F2DC]/30 uppercase tracking-wider mb-2">
            <Sparkles className="w-3.5 h-3.5 text-[#F8F2DC]" />
            <span>Edición Campo &amp; Nube</span>
          </span>
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#FFFDF9]">
            ¡Bienvenido a MUUMORIA!
          </h2>
          <p className="text-xs text-[#F8F2DC]/85 mt-1 max-w-sm mx-auto leading-relaxed">
            Gestión técnica, reproductiva y financiera de tu hato en campo y en la nube.
          </p>
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto text-xs text-[#173B33] flex-1">
          
          {/* Key Advantages for the Rancher */}
          <div className="space-y-2.5">
            <div className="flex items-start space-x-3 bg-[#EEF4E3] border border-[#C9DDA8] p-3 rounded-2xl">
              <ShieldCheck className="w-5 h-5 text-[#2F5D3A] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[#173B33] block text-xs">Tus Datos son 100% Privados</span>
                <p className="text-[11px] text-[#6B7A74] mt-0.5">
                  Tus vacas y finanzas se guardan en la memoria local de tu dispositivo. Ningún otro ganadero puede ver tu información.
                </p>
              </div>
            </div>

            <div className="flex items-start space-x-3 bg-[#FAF6EF] border border-[#E8E0D0] p-3 rounded-2xl">
              <WifiOff className="w-5 h-5 text-[#0F3D36] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[#173B33] block text-xs">Funciona en el Potrero Sin Internet</span>
                <p className="text-[11px] text-[#6B7A74] mt-0.5">
                  Puedes registrar pesajes, partos o litros de leche en zonas rurales sin cobertura. Los datos se guardan y sincronizan automáticamente.
                </p>
              </div>
            </div>

            {!isAuthenticated && onOpenAuth && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#FDF1D6]/70 border border-[#E8D2A6] p-3 rounded-2xl">
                <div className="flex items-start space-x-2.5">
                  <Cloud className="w-5 h-5 text-[#C8602F] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-[#173B33] block text-xs">
                      Protege tus datos en la nube (Recomendado)
                    </span>
                    <p className="text-[11px] text-[#6B7A74] mt-0.5">
                      Inicia sesión o crea tu cuenta gratis para respaldar tu hato y no perder tus cambios si cambias de dispositivo.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (dontShowAgain) {
                      localStorage.setItem('has_seen_pilot_welcome', 'true');
                    }
                    onClose();
                    onOpenAuth();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9] text-[11px] font-semibold shrink-0 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Iniciar sesión</span>
                </button>
              </div>
            )}
          </div>

          {/* Decision: How to start */}
          <div>
            <h4 className="font-bold text-[#6B7A74] uppercase tracking-wider text-[11px] mb-2.5">
              ¿Cómo deseas iniciar hoy?
            </h4>

            <div className="space-y-2.5">
              {/* Option A (Default): Clean Farm */}
              <button
                onClick={() => handleFinish('clean')}
                className="w-full p-4 rounded-2xl border-2 border-[#0F3D36] bg-[#EEF4E3]/60 hover:bg-[#EEF4E3] transition-all text-left flex items-start justify-between group shadow-2xs"
              >
                <div className="space-y-1 pr-3">
                  <div className="font-bold text-[#173B33] text-xs sm:text-sm flex items-center space-x-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#2F5D3A]" />
                    <span>Comenzar desde Cero (Recomendado)</span>
                  </div>
                  <p className="text-[11px] text-[#6B7A74] leading-relaxed">
                    Inicia con tu finca limpia para registrar las chapetas, pesajes y datos reales de tu propio hato.
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#C8602F] text-[#FFFDF9] shrink-0">
                  Iniciar
                </span>
              </button>

              {/* Option B: Demo */}
              <button
                onClick={() => handleFinish('demo')}
                className="w-full p-3.5 rounded-2xl border border-[#E8E0D0] bg-[#FFFDF9] hover:bg-[#FAF6EF] transition-all text-left flex items-start justify-between text-[#173B33]"
              >
                <div className="space-y-0.5 pr-3">
                  <div className="font-bold text-[#173B33] text-xs flex items-center space-x-1.5">
                    <Play className="w-3.5 h-3.5 text-[#486859]" />
                    <span>Explorar Datos de Demostración</span>
                  </div>
                  <p className="text-[11px] text-[#6B7A74]">
                    Carga animales de ejemplo, ordeños y partos programados para probar las funciones de inmediato.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F1EADB] text-[#173B33] shrink-0">
                  Demo
                </span>
              </button>
            </div>
          </div>

          {/* Don't show again toggle */}
          <div className="pt-2 flex items-center justify-between border-t border-[#E8E0D0] text-[11px] text-[#6B7A74]">
            <label className="flex items-center space-x-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={e => setDontShowAgain(e.target.checked)}
                className="w-4 h-4 rounded border-[#E8E0D0] text-[#0F3D36] focus:ring-[#0F3D36]"
              />
              <span>Recordar mi elección en este dispositivo</span>
            </label>

            <button
              onClick={() => handleFinish('clean')}
              className="text-[#C8602F] font-bold hover:underline"
            >
              Empezar desde cero →
            </button>
          </div>

          <div className="flex items-center justify-center gap-3 text-[11px] text-[#6B7A74] pt-1">
            <a href="/privacidad" className="hover:text-[#173B33] underline">
              Política de Privacidad
            </a>
            <span>·</span>
            <a href="/terminos" className="hover:text-[#173B33] underline">
              Términos de Servicio
            </a>
          </div>

        </div>

      </div>
    </div>
  );
};
