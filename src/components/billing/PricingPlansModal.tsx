import React, { useEffect, useState } from 'react';
import {
  X,
  Check,
  ShieldCheck,
  WifiOff,
  CreditCard,
  Smartphone,
  RefreshCw,
  Crown,
  Users,
  Bot,
  ExternalLink,
} from 'lucide-react';
import { useOptionalAuth } from '../../context/AuthContext';
import { useEntitlement } from '../../context/EntitlementContext';
import {
  formatPlanPrice,
  isNativeMobileShell,
  type BillingPlanDTO,
  type EffectiveEntitlementDTO,
} from '../../services/billingService';
import {
  fetchNativeStoreOfferings,
  PLAY_STORE_SUBSCRIPTIONS_URL,
  purchaseNativePlan,
  restoreNativePurchases,
  type NativeStorePackage,
} from '../../services/nativeBilling';

interface PricingPlansModalProps {
  onClose: () => void;
  onOpenAuth?: () => void;
}

export const PricingPlansModal: React.FC<PricingPlansModalProps> = ({
  onClose,
  onOpenAuth,
}) => {
  const auth = useOptionalAuth();
  const {
    catalog,
    entitlement,
    preferredCurrency,
    setPreferredCurrency,
    offlineState,
    daysRemainingOffline,
    isReadOnly,
    applyServerEntitlement,
    refreshCatalogAndEntitlement,
  } = useEntitlement();

  const isNative = isNativeMobileShell();
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [nativePackages, setNativePackages] = useState<Record<string, NativeStorePackage>>({});

  const activePlans = catalog.plans.filter((p) => p.active);

  useEffect(() => {
    if (!isNative) return;
    let cancelled = false;
    void fetchNativeStoreOfferings(auth?.user?.id).then((pkgs) => {
      if (!cancelled) setNativePackages(pkgs);
    });
    return () => {
      cancelled = true;
    };
  }, [isNative, auth?.user?.id]);

  const syncNativeEntitlementWithServer = async () => {
    if (!auth?.apiFetch) return null;
    const res = await auth.apiFetch('/api/billing/revenuecat-sync', { method: 'POST' });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      hasActiveEntitlement?: boolean;
      entitlement?: EffectiveEntitlementDTO;
      leaseToken?: string;
      error?: string;
    };
    if (res.ok && data.ok && data.entitlement) {
      applyServerEntitlement(data.entitlement, data.leaseToken);
      await refreshCatalogAndEntitlement();
      return data;
    }
    return data;
  };

  const handleSelectPlan = async (plan: BillingPlanDTO) => {
    setFeedback(null);
    setSelectedPlanId(plan.planId);

    if (!auth?.isAuthenticated || !auth?.user?.id) {
      onClose();
      onOpenAuth?.();
      return;
    }

    if (isNative) {
      if (catalog.config.promoActive) {
        setFeedback(
          'Tienes acceso promocional gratuito completo activo. No necesitas realizar ningún pago todavía.'
        );
        return;
      }

      setIsBusy(true);
      try {
        const result = await purchaseNativePlan(plan.planId, auth.user.id);
        if (result.cancelled) {
          setFeedback('Compra cancelada. No se realizó ningún cargo.');
          return;
        }
        if (!result.ok) {
          setFeedback(result.error || 'No se pudo completar la compra en Google Play.');
          return;
        }
        const synced = await syncNativeEntitlementWithServer();
        if (synced?.ok) {
          setFeedback('Compra verificada con Google Play. Tu licencia está activa.');
        } else {
          setFeedback(
            'Compra realizada en Google Play. Si tu licencia tarda unos segundos en reflejarse, pulsa "Restaurar compras".'
          );
        }
      } catch {
        setFeedback('Error de conexión al validar tu compra con el servidor.');
      } finally {
        setIsBusy(false);
      }
      return;
    }

    setIsBusy(true);
    try {
      const res = await auth.apiFetch('/api/billing/checkout-intent', {
        method: 'POST',
        body: JSON.stringify({
          planId: plan.planId,
          currency: preferredCurrency,
          channel: 'web',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback(data.error || 'No se pudo iniciar la selección de plan.');
        return;
      }
      setFeedback(
        data.message ||
          'Plan seleccionado. Durante el lanzamiento promocional tienes acceso completo gratuito.'
      );
    } catch {
      setFeedback('Sin conexión al servidor. Intenta nuevamente cuando tengas señal.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRestoreNativePurchases = async () => {
    setFeedback(null);
    if (!auth?.isAuthenticated || !auth?.user?.id) {
      onClose();
      onOpenAuth?.();
      return;
    }
    setIsBusy(true);
    try {
      const restored = await restoreNativePurchases(auth.user.id);
      if (!restored.ok) {
        setFeedback(restored.error || 'No se pudieron restaurar las compras.');
        return;
      }
      const synced = await syncNativeEntitlementWithServer();
      if (restored.hasActiveEntitlement || synced?.hasActiveEntitlement) {
        setFeedback('Compras restauradas y licencia sincronizada con tu cuenta.');
      } else {
        setFeedback('No se encontraron compras activas en esta cuenta de Google Play.');
      }
    } catch {
      setFeedback('Sin conexión al servidor para verificar tus compras.');
    } finally {
      setIsBusy(false);
    }
  };

  const promoEndsLabel = catalog.config.promoEndsAt
    ? new Date(catalog.config.promoEndsAt).toLocaleDateString('es-CO', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0B2F2A]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Planes y Licencia de MUUMORIA"
        className="bg-[#FFFDF9] rounded-2xl max-w-5xl w-full shadow-2xl border border-[#E8E0D0] overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-5 sm:px-7 py-4 border-b border-[#E8E0D0] bg-[#FAF6EF] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0F3D36] text-[#C5D9A3] flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif text-lg sm:text-xl font-bold text-[#173B33]">
                Planes y Licencia MUUMORIA
              </h2>
              <p className="text-xs text-[#6B7A74]">
                Titularidad por cuenta · Tus colaboradores invitados heredan tu plan sin pagar dos veces
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar planes y licencia"
            className="p-2 rounded-xl text-[#6B7A74] hover:text-[#173B33] hover:bg-[#F1EADB] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 sm:p-7 overflow-y-auto space-y-6">
          {/* Promo / Current License Banner */}
          <div
            className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isReadOnly
                ? 'bg-[#FBE4DF] border-[#F2C0B6] text-[#9B3321]'
                : 'bg-[#EEF4E3] border-[#D5E4BD] text-[#173B33]'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium">
                <ShieldCheck className="w-4 h-4 text-[#2F5D3A]" strokeWidth={1.5} />
                <span>
                  {isReadOnly
                    ? 'Licencia en modo solo lectura'
                    : catalog.config.promoActive
                    ? 'Acceso promocional gratuito activo'
                    : 'Estado de licencia'}
                </span>
              </div>
              <p className="text-xs sm:text-[13px] leading-relaxed">
                {isReadOnly ? (
                  <>
                    Superaste los {catalog.config.offlineGraceDays} días sin verificar conexión o tu
                    suscripción venció. Puedes consultar todo tu hato y exportar respaldos libremente.
                  </>
                ) : catalog.config.promoActive ? (
                  <>
                    Todas las herramientas ganaderas y sincronización en la nube están habilitadas sin
                    costo{promoEndsLabel ? ` hasta el ${promoEndsLabel}` : ' por tiempo limitado'}.
                    Conserva tus datos y exportaciones siempre.
                  </>
                ) : (
                  <>
                    Estado actual: <strong>{entitlement?.status || 'Activo'}</strong> · Gracia offline
                    restante: <strong>{daysRemainingOffline} días</strong> ({offlineState}).
                  </>
                )}
              </p>
            </div>

            {entitlement && (
              <div className="flex items-center gap-2 bg-[#FFFDF9]/80 px-3.5 py-2 rounded-xl border border-[#E8E0D0] shrink-0 text-xs">
                <Bot className="w-4 h-4 text-[#2F5D3A]" />
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#6B7A74] font-semibold">
                    Asistente IA (este mes)
                  </div>
                  <div className="font-bold text-[#173B33] tabular-nums">
                    {entitlement.aiQueriesUsed} / {entitlement.aiMonthlyLimit} consultas
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Currency & Gateway Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 text-xs text-[#486859]">
              {isNative ? (
                <>
                  <Smartphone className="w-4 h-4 text-[#173B33]" />
                  <span>Pagos seguros gestionados por Google Play</span>
                </>
              ) : (
                <>
                  <CreditCard className="w-4 h-4 text-[#173B33]" />
                  <span>
                    {preferredCurrency === 'COP'
                      ? 'Ubicación Colombia (COP) · Pasarela Wompi (PSE, Nequi, Bancolombia y tarjetas)'
                      : 'Tarifa Internacional (USD) · Tarjetas globales vía Wompi'}
                  </span>
                </>
              )}
            </div>

            {!isNative && (
              <div
                className="inline-flex rounded-xl border border-[#E8E0D0] bg-[#FAF6EF] p-1 self-start"
                role="group"
                aria-label="Moneda de visualización"
              >
                <button
                  type="button"
                  onClick={() => setPreferredCurrency('COP')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    preferredCurrency === 'COP'
                      ? 'bg-[#0F3D36] text-[#FFFDF9]'
                      : 'text-[#486859] hover:text-[#173B33]'
                  }`}
                >
                  COP · Colombia
                </button>
                <button
                  type="button"
                  onClick={() => setPreferredCurrency('USD')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    preferredCurrency === 'USD'
                      ? 'bg-[#0F3D36] text-[#FFFDF9]'
                      : 'text-[#486859] hover:text-[#173B33]'
                  }`}
                >
                  USD · Global
                </button>
              </div>
            )}
          </div>

          {/* Plans Responsive Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {activePlans.map((plan) => {
              const isAnnual = plan.billingCycle === 'annual';
              const isLifetime = plan.billingCycle === 'lifetime';
              const isSelected = selectedPlanId === plan.planId || entitlement?.planId === plan.planId;

              return (
                <div
                  key={plan.planId}
                  className={`rounded-2xl border p-5 flex flex-col justify-between transition-colors ${
                    isAnnual
                      ? 'border-2 border-[#0F3D36] bg-[#FAF6EF] shadow-md relative'
                      : 'border-[#E8E0D0] bg-[#FFFDF9]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#486859]">
                        {plan.billingCycle === 'monthly'
                          ? 'Mensual'
                          : plan.billingCycle === 'annual'
                          ? 'Anual'
                          : 'Pago único'}
                      </span>
                      {isAnnual && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#C5D9A3] text-[#173B33]">
                          Ahorra 30%
                        </span>
                      )}
                      {isLifetime && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#F3DFD6] text-[#9B3321]">
                          Fundador
                        </span>
                      )}
                    </div>

                    <h3 className="font-serif text-lg font-bold text-[#173B33]">{plan.name}</h3>
                    <p className="text-xs text-[#6B7A74] mt-1 min-h-[2.5rem]">{plan.description}</p>

                    <div className="mt-4 pb-4 border-b border-[#E8E0D0]">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-2xl font-semibold text-[#173B33] tabular-nums">
                          {isNative && nativePackages[plan.planId]?.priceString
                            ? nativePackages[plan.planId].priceString
                            : formatPlanPrice(plan, preferredCurrency)}
                        </span>
                        <span className="text-xs text-[#6B7A74]">
                          {plan.billingCycle === 'monthly'
                            ? '/ mes'
                            : plan.billingCycle === 'annual'
                            ? '/ año'
                            : 'único pago'}
                        </span>
                      </div>
                      {catalog.config.promoActive && (
                        <p className="text-[11px] font-semibold text-[#2F5D3A] mt-1">
                          Hoy $0 durante periodo promocional
                        </p>
                      )}
                    </div>

                    <ul className="mt-4 space-y-2 text-xs text-[#35453E]">
                      {plan.features.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Check className="w-4 h-4 text-[#2F5D3A] shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSelectPlan(plan)}
                    className={`mt-5 w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-colors ${
                      isAnnual
                        ? 'bg-[#C8602F] hover:bg-[#B15226] text-[#FFFDF9]'
                        : isSelected
                        ? 'bg-[#0F3D36] text-[#FFFDF9]'
                        : 'bg-[#F1EADB] hover:bg-[#E8E0D0] text-[#173B33]'
                    } disabled:opacity-50`}
                  >
                    {!auth?.isAuthenticated
                      ? 'Iniciar sesión para activar'
                      : isNative
                      ? catalog.config.promoActive
                        ? 'Incluido en acceso gratuito'
                        : 'Suscribirse en Google Play'
                      : catalog.config.promoActive
                      ? 'Pre-seleccionar plan (hoy $0)'
                      : 'Continuar con Wompi'}
                  </button>
                </div>
              );
            })}
          </div>

          {feedback && (
            <div className="rounded-xl border border-[#D5E4BD] bg-[#EEF4E3] px-4 py-3 text-xs font-semibold text-[#173B33]">
              {feedback}
            </div>
          )}

          {/* Guarantees & Compliance Footer */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E8E0D0] text-[11px] text-[#6B7A74]">
            <div className="flex items-start gap-2">
              <WifiOff className="w-4 h-4 text-[#173B33] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#173B33]">Gracia de {catalog.config.offlineGraceDays} días offline:</strong>{' '}
                trabaja en potrero sin señal; al superar los {catalog.config.offlineGraceDays} días pasa a
                solo lectura sin borrar ningún dato.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Users className="w-4 h-4 text-[#173B33] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#173B33]">Equipo incluido:</strong> veterinarios y trabajadores
                invitados a tu finca heredan tu licencia automáticamente.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#173B33] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#173B33]">Límite justo de IA y Lifetime:</strong>{' '}
                todos los planes protegen la cuota gratuita IA y garantizan exportación Excel/Backup siempre.
              </span>
            </div>
          </div>

          {isNative && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-[#E8E0D0] text-[11px] text-[#6B7A74]">
              <span>
                Las suscripciones se renuevan automáticamente salvo cancelación 24h antes en Google Play.
                Lifetime es compra única no consumible para las funciones vigentes.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {entitlement?.provider === 'google_play' && !entitlement.isLifetime && (
                  <a
                    href={PLAY_STORE_SUBSCRIPTIONS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E8E0D0] bg-white text-[#173B33] font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Gestionar suscripción
                  </a>
                )}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleRestoreNativePurchases()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8E0D0] bg-[#FAF6EF] text-[#173B33] font-bold disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                  Restaurar compras
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
