import React, { useState } from 'react';
import { ArrowLeft, ShieldCheck, FileText, Trash2 } from 'lucide-react';
import {
  AccountDeletionGuideBody,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_POLICY_VERSION,
  PrivacyPolicyBody,
  TermsOfServiceBody,
} from './LegalDocuments';

interface LegalPageViewProps {
  initialTab: 'privacy' | 'terms' | 'delete';
  onBackToApp: () => void;
}

export const LegalPageView: React.FC<LegalPageViewProps> = ({ initialTab, onBackToApp }) => {
  const [activeTab, setActiveTab] = useState<'privacy' | 'terms' | 'delete'>(initialTab);

  const switchTab = (tab: 'privacy' | 'terms' | 'delete') => {
    setActiveTab(tab);
    const targetPath =
      tab === 'privacy' ? '/privacidad' : tab === 'terms' ? '/terminos' : '/eliminar-cuenta';
    if (window.location.pathname !== targetPath) {
      window.history.replaceState({}, '', targetPath);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF6EF] text-[#173B33] flex flex-col">
      <header className="border-b border-[#E8E0D0] bg-[#FFFDF9]/90 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src="/brand/logo/logo.svg" alt="MUUMORIA" className="w-8 h-8 rounded-lg" />
            <div>
              <span className="font-serif text-lg font-bold tracking-tight text-[#173B33]">MUUMORIA</span>
              <span className="hidden sm:inline text-xs text-[#6B7A74] ml-2">
                Centro Legal y Privacidad
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToApp}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E8E0D0] bg-[#FAF6EF] hover:bg-[#F1EADB] text-xs font-semibold text-[#173B33] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Ir a la aplicación
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => switchTab('privacy')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
              activeTab === 'privacy'
                ? 'bg-[#173B33] text-white border-[#173B33]'
                : 'bg-[#FFFDF9] text-[#486859] border-[#E8E0D0] hover:bg-[#F1EADB]'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            Política de Privacidad
          </button>
          <button
            type="button"
            onClick={() => switchTab('terms')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
              activeTab === 'terms'
                ? 'bg-[#173B33] text-white border-[#173B33]'
                : 'bg-[#FFFDF9] text-[#486859] border-[#E8E0D0] hover:bg-[#F1EADB]'
            }`}
          >
            <FileText className="w-4 h-4" />
            Términos de Servicio
          </button>
          <button
            type="button"
            onClick={() => switchTab('delete')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
              activeTab === 'delete'
                ? 'bg-rose-700 text-white border-rose-700'
                : 'bg-[#FFFDF9] text-rose-700 border-rose-200 hover:bg-rose-50'
            }`}
          >
            <Trash2 className="w-4 h-4" />
            Eliminar Cuenta
          </button>
        </div>

        <article className="rounded-2xl border border-[#E8E0D0] bg-[#FFFDF9] p-6 sm:p-8 shadow-sm space-y-5">
          <div className="border-b border-[#E8E0D0] pb-4">
            <h1 className="font-serif text-2xl font-bold text-[#173B33]">
              {activeTab === 'privacy'
                ? 'Política de Privacidad y Tratamiento de Datos Personales'
                : activeTab === 'terms'
                ? 'Términos y Condiciones de Servicio'
                : 'Solicitud de Eliminación de Cuenta y Datos'}
            </h1>
            <p className="text-xs text-[#6B7A74] mt-1">
              Versión {LEGAL_POLICY_VERSION} · Vigente desde el {LEGAL_EFFECTIVE_DATE} · MUUMORIA
            </p>
          </div>

          {activeTab === 'privacy' ? (
            <PrivacyPolicyBody />
          ) : activeTab === 'terms' ? (
            <TermsOfServiceBody />
          ) : (
            <AccountDeletionGuideBody />
          )}
        </article>
      </main>
    </div>
  );
};
