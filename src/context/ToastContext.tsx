import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

let nextToastId = 1;

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const showToast = useCallback((message: string, variant: ToastVariant = 'success') => {
    const id = nextToastId++;
    setToasts(prev => [...prev.slice(-2), { id, message, variant }]);
    window.setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3400);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="fixed bottom-20 sm:bottom-5 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] sm:w-auto pointer-events-none"
        >
          {toasts.map(t => {
            const styles =
              t.variant === 'error'
                ? 'bg-[#2B1512] text-[#FDE8E4] border-[#8B3124]'
                : t.variant === 'info'
                ? 'bg-[#18392B] text-[#F8F2DC] border-[#31614C]'
                : 'bg-[#173B33] text-[#F8F2DC] border-[#2F6A52]';
            const Icon =
              t.variant === 'error' ? AlertCircle : t.variant === 'info' ? Info : CheckCircle2;
            const iconColor =
              t.variant === 'error'
                ? 'text-[#F89C8D]'
                : t.variant === 'info'
                ? 'text-[#BFE3D2]'
                : 'text-[#A8DE9F]';

            return (
              <div
                key={t.id}
                role="status"
                className={`pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border shadow-lg text-xs font-semibold ${styles}`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
                <span className="flex-1 leading-snug">{t.message}</span>
                <button
                  type="button"
                  onClick={() => dismiss(t.id)}
                  aria-label="Cerrar notificación"
                  className="p-0.5 opacity-70 hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
