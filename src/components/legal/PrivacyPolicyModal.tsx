import React, { useState } from 'react';
import { X, ShieldCheck, FileText, ExternalLink } from 'lucide-react';
import {
  LEGAL_EFFECTIVE_DATE,
  LEGAL_POLICY_VERSION,
  PrivacyPolicyBody,
  TermsOfServiceBody,
} from './LegalDocuments';

interface PrivacyPolicyModalProps {
  onClose: () => void;
  initialDoc?: 'privacy' | 'terms';
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({
  onClose,
  initialDoc = 'privacy',
}) => {
  const [docTab, setDocTab] = useState<'privacy' | 'terms'>(initialDoc);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#FFFDF9] rounded-2xl max-w-2xl w-full shadow-2xl border border-[#E8E0D0] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E8E0D0] flex items-center justify-between bg-[#FAF6EF]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#EEF4E3] text-[#173B33] flex items-center justify-center">
              {docTab === 'privacy' ? <ShieldCheck className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-[#173B33]">
                {docTab === 'privacy'
                  ? 'Política de Privacidad y Tratamiento de Datos'
                  : 'Términos y Condiciones de Servicio'}
              </h2>
              <p className="text-[11px] text-[#6B7A74]">
                Versión {LEGAL_POLICY_VERSION} · Vigente: {LEGAL_EFFECTIVE_DATE}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-[#6B7A74] hover:text-[#173B33] hover:bg-[#F1EADB] transition-colors"
            aria-label="Cerrar política de privacidad"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Document Switcher */}
        <div className="px-6 pt-3 pb-2 border-b border-[#E8E0D0]/70 bg-[#FFFDF9] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDocTab('privacy')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                docTab === 'privacy'
                  ? 'bg-[#173B33] text-white'
                  : 'bg-[#FAF6EF] text-[#486859] hover:bg-[#F1EADB]'
              }`}
            >
              Política de Privacidad
            </button>
            <button
              type="button"
              onClick={() => setDocTab('terms')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                docTab === 'terms'
                  ? 'bg-[#173B33] text-white'
                  : 'bg-[#FAF6EF] text-[#486859] hover:bg-[#F1EADB]'
              }`}
            >
              Términos de Servicio
            </button>
          </div>
          <a
            href={docTab === 'privacy' ? '/privacidad' : '/terminos'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2F5D3A] hover:underline"
          >
            Abrir enlace público
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto">
          {docTab === 'privacy' ? <PrivacyPolicyBody /> : <TermsOfServiceBody />}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#E8E0D0] bg-[#FAF6EF] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold rounded-xl bg-[#173B33] hover:bg-[#0F3D36] text-white transition-colors"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
