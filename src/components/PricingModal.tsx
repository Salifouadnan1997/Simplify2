import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setPlan, getCurrentPlan } from '../lib/quotaService';
import { authService } from '../lib/authService';
import { getPlanName, getPlanFeatureLabel, formatCurrency } from '../i18n';
import { socket } from '../lib/socketClient';

interface PricingModalProps {
  onClose: () => void;
  initialTab?: 'plans' | 'packs';
}

interface DynamicPlan {
  id: string;
  name: string;
  description?: string;
  price: number;
  currency?: string;
  period?: string;
  billingPeriod?: string;
  apiCredits?: number;
  api_credits?: number;
  features: string[];
}

interface CreditPackItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  creditsAmount: number;
  price: number;
  currency: string;
  isPopular: boolean;
  displayOrder: number;
}

const CANONICAL_PLAN_ORDER: Record<string, number> = {
  free: 1,
  essentiel: 2,
  pro: 3,
  business: 4,
  education: 5,
};

export const PricingModal: React.FC<PricingModalProps> = ({ onClose, initialTab = 'plans' }) => {
  const { t, i18n } = useTranslation();
  const [activeTab, setActiveTab] = useState<'plans' | 'packs'>(initialTab);
  const [isLoading, setIsLoading] = useState<string | null>(null);
  const [plans, setPlans] = useState<DynamicPlan[]>([]);
  const [packs, setPacks] = useState<CreditPackItem[]>([]);
  const [fetchingPlans, setFetchingPlans] = useState(true);
  const [fetchingPacks, setFetchingPacks] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showEducationContact, setShowEducationContact] = useState(false);
  const currentPlan = getCurrentPlan();

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let isMounted = true;

    const loadPlans = () => {
      fetch('/api/plans', { cache: 'no-store' })
        .then((r) => r.json())
        .then((data) => {
          if (isMounted && Array.isArray(data)) setPlans(data);
          if (isMounted) setFetchingPlans(false);
        })
        .catch((err) => {
          console.error('Failed to load plans', err);
          if (isMounted) setFetchingPlans(false);
        });
    };

    const loadPacks = () => {
      fetch('/api/monetization/packs', { cache: 'no-store' })
        .then((r) => r.json())
        .then((data) => {
          if (isMounted && data?.success && Array.isArray(data.packs)) {
            setPacks(data.packs);
          }
          if (isMounted) setFetchingPacks(false);
        })
        .catch((err) => {
          console.error('Failed to load credit packs', err);
          if (isMounted) setFetchingPacks(false);
        });
    };

    loadPlans();
    loadPacks();

    const handleAdminSettingsUpdated = (payload: any) => {
      if (!payload || payload.key === 'plans' || payload.key === 'subscription_plans') {
        loadPlans();
      }
    };
    socket.on('admin-settings-updated', handleAdminSettingsUpdated);
    return () => {
      isMounted = false;
      socket.off('admin-settings-updated', handleAdminSettingsUpdated);
    };
  }, []);

  const orderedPlans = useMemo(() => {
    const filtered = plans.filter((p) => {
      const id = String(p.id || '').toLowerCase();
      // Exclude internal automated test fixtures from public commercial modal
      if (id.startsWith('plan_test_') || id.startsWith('plan_custom_') || id.startsWith('plan_vip_')) {
        return false;
      }
      return true;
    });
    const source = filtered.length > 0 ? filtered : plans;
    return [...source].sort((a, b) => {
      const rankA = CANONICAL_PLAN_ORDER[String(a.id || '').toLowerCase()] ?? 50;
      const rankB = CANONICAL_PLAN_ORDER[String(b.id || '').toLowerCase()] ?? 50;
      if (rankA !== rankB) return rankA - rankB;
      return Number(a.price || 0) - Number(b.price || 0);
    });
  }, [plans]);

  const handleSelectPlan = async (plan: DynamicPlan) => {
    setErrorMessage(null);
    const planId = plan.id;
    const isCustomQuote = plan.billingPeriod === 'custom' || planId === 'education';

    if (isCustomQuote) {
      setShowEducationContact(true);
      return;
    }

    const token = await authService.getFreshToken();
    const authHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token && token !== 'guest-local-session' && !token.startsWith('guest-')) {
      authHeaders['Authorization'] = `Bearer ${token}`;
    }

    if (plan.price === 0 || planId === 'free' || planId === 'plan_free') {
      try {
        setIsLoading(planId);
        if (authHeaders['Authorization']) {
          const res = await fetch('/api/payments/downgrade', {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({}),
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            setErrorMessage(errData.error || 'Impossible de passer au forfait gratuit.');
            setIsLoading(null);
            return;
          }
        }
        await setPlan(planId as any);
        window.location.reload();
      } catch {
        setErrorMessage(t('errors.paymentNetworkError'));
        setIsLoading(null);
      }
      return;
    }

    if (!authHeaders['Authorization']) {
      setErrorMessage('Veuillez vous connecter à votre compte avant de souscrire à un forfait payant.');
      return;
    }

    try {
      setIsLoading(planId);
      const user = await authService.getCurrentUser();

      const response = await fetch('/api/payments/initialize', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          planId,
          firstName: user?.email ? user.email.split('@')[0] : t('shell.userDefault'),
          lastName: 'Simplify',
          returnUrl: `${window.location.origin}/?monerooPaymentStatus=pending&plan=${encodeURIComponent(planId)}`,
        }),
      });

      const data = await response.json().catch(() => ({}));
      const checkoutUrl = data?.data?.checkout_url || data?.checkoutUrl;
      if (response.ok && checkoutUrl) {
        window.location.href = checkoutUrl;
      } else {
        setErrorMessage(data.error || t('errors.paymentInitError'));
        setIsLoading(null);
      }
    } catch (err) {
      console.error('Payment error:', err);
      setErrorMessage(t('errors.paymentNetworkError'));
      setIsLoading(null);
    }
  };

  const handleBuyPack = async (pack: CreditPackItem) => {
    setErrorMessage(null);
    const token = await authService.getFreshToken();
    if (!token || token === 'guest-local-session' || token.startsWith('guest-')) {
      setErrorMessage('Veuillez vous connecter à votre compte avant d’acheter un pack de crédits.');
      return;
    }

    try {
      setIsLoading(pack.id);
      const user = await authService.getCurrentUser();
      const response = await fetch('/api/monetization/packs/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          packId: pack.id,
          firstName: user?.email ? user.email.split('@')[0] : t('shell.userDefault'),
          lastName: 'Simplify',
          returnUrl: `${window.location.origin}/?monerooPaymentStatus=pending&pack=${encodeURIComponent(pack.id)}`,
        }),
      });

      const data = await response.json().catch(() => ({}));
      const checkoutUrl = data?.checkoutUrl || data?.data?.checkout_url;
      if (response.ok && checkoutUrl) {
        window.location.href = checkoutUrl;
      } else {
        setErrorMessage(data?.error || 'Impossible d’initialiser l’achat du pack de crédits.');
        setIsLoading(null);
      }
    } catch (err) {
      console.error('Pack checkout error:', err);
      setErrorMessage('Erreur réseau lors de l’initialisation du paiement.');
      setIsLoading(null);
    }
  };

  const getLocalizedPeriod = (period?: string) => {
    const normalized = (period || '').toLowerCase().trim();
    if (!normalized || normalized === 'mois' || normalized === 'month' || normalized === 'monthly' || normalized === 'mensuel') {
      return t('pricing.month');
    }
    if (normalized === 'an' || normalized === 'année' || normalized === 'year' || normalized === 'yearly' || normalized === 'annual' || normalized === 'annuel') {
      return t('pricing.year');
    }
    return period;
  };

  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[94vh] overflow-y-auto relative border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={onClose}
          title={t('common.close')}
          aria-label={t('common.close')}
          className="absolute top-4 right-4 h-9 w-9 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-900 hover:text-white border border-slate-300 dark:border-slate-700 rounded-lg transition-colors z-10 cursor-pointer flex items-center justify-center font-bold text-sm"
        >
          ✕
        </button>

        {/* Top Header */}
        <div className="px-6 sm:px-8 pt-8 pb-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-center">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100">
            Offres Simplify & Packs de Crédits
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl mx-auto mt-2">
            Choisissez un abonnement mensuel ou rechargez votre portefeuille à la carte. Tous les outils locaux restent gratuits.
          </p>

          {/* Segmented Mode Switcher */}
          <div className="mt-5 inline-flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setActiveTab('plans');
                setErrorMessage(null);
              }}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'plans'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              📋 Abonnements mensuels
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('packs');
                setErrorMessage(null);
              }}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'packs'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              🪙 Packs de crédits (PAYG)
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 max-w-xl mx-auto rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-medium text-rose-800 flex items-center justify-between gap-3 text-left"
            >
              <span>⚠️ {errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-xs font-bold text-rose-700 hover:text-rose-950 shrink-0 cursor-pointer"
              >
                Fermer
              </button>
            </div>
          )}

          {showEducationContact && (
            <div className="mt-4 max-w-2xl mx-auto rounded-xl border border-indigo-200 bg-indigo-50 dark:bg-indigo-950/40 dark:border-indigo-800 px-4 py-3 text-xs sm:text-sm text-indigo-900 dark:text-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left">
              <span>
                🎓 <strong>Offre Éducation sur devis :</strong> contactez notre équipe à{' '}
                <a href="mailto:contact@simplify.app?subject=Devis%20Offre%20Education%20Simplify" className="underline font-bold">
                  contact@simplify.app
                </a>{' '}
                en précisant le nombre d’enseignants et d’apprenants.
              </span>
              <button
                type="button"
                onClick={() => setShowEducationContact(false)}
                className="text-xs font-bold underline shrink-0 cursor-pointer"
              >
                Fermer
              </button>
            </div>
          )}
        </div>

        {/* TAB 1: SUBSCRIPTION PLANS */}
        {activeTab === 'plans' && (
          <div className="p-6 sm:p-8">
            {fetchingPlans ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-80 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
                {orderedPlans.map((plan) => {
                  const idLower = String(plan.id || '').toLowerCase();
                  const isFree = idLower === 'free' || idLower === 'plan_free';
                  const isPro = idLower === 'pro' || idLower === 'plan_pro';
                  const isEducation = plan.billingPeriod === 'custom' || idLower === 'education';
                  const isCurrent =
                    currentPlan === plan.id ||
                    (isFree && (currentPlan === 'free' || currentPlan === ('plan_free' as string)));
                  const planDisplayName = getPlanName(plan.id, t, i18n.language) || plan.name;
                  const monthlyCredits = Number(plan.apiCredits ?? plan.api_credits ?? 0);

                  return (
                    <div
                      key={plan.id}
                      className={`rounded-xl p-5 flex flex-col bg-white dark:bg-slate-800/80 border transition-colors ${
                        isPro
                          ? 'border-2 border-indigo-600 shadow-md'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <h3 className={`text-base font-bold ${isPro ? 'text-indigo-700 dark:text-indigo-400' : 'text-slate-900 dark:text-slate-100'}`}>
                          {planDisplayName}
                        </h3>
                        {isPro && (
                          <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                            ⭐ Recommandé
                          </span>
                        )}
                      </div>

                      <div className="mt-2 mb-2">
                        {isEducation ? (
                          <span className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                            Sur devis
                          </span>
                        ) : (
                          <div className="flex items-baseline gap-1">
                            <span className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatCurrency(plan.price, plan.currency || 'XOF', i18n.language)}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                              /{getLocalizedPeriod(plan.period || plan.billingPeriod)}
                            </span>
                          </div>
                        )}
                      </div>

                      <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 mb-3 tabular-nums">
                        {isFree
                          ? '🎁 +25 crédits bonus unique'
                          : isEducation
                            ? '🎓 Enveloppe crédits sur mesure'
                            : monthlyCredits > 0
                              ? `⚡ ${monthlyCredits.toLocaleString('fr-FR')} crédits / mois`
                              : 'Forfait standard'}
                      </p>

                      <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 min-h-[36px]">
                        {plan.description || (isFree ? t('pricing.freeDesc') : isPro ? t('pricing.proDesc') : t('pricing.businessDesc'))}
                      </p>

                      <button
                        type="button"
                        onClick={() => handleSelectPlan(plan)}
                        disabled={isLoading !== null || isCurrent}
                        className={`w-full py-2.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 mb-5 ${
                          isPro
                            ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                            : isEducation
                              ? 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-900 dark:text-slate-100'
                              : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900'
                        }`}
                      >
                        {isLoading === plan.id
                          ? '⏳ Initialisation...'
                          : isCurrent
                            ? '✅ Forfait actuel'
                            : isEducation
                              ? '📩 Demander un devis'
                              : isFree
                                ? 'Passer au Gratuit'
                                : `Choisir ${planDisplayName}`}
                      </button>

                      <div className="space-y-2.5 flex-1 border-t border-slate-100 dark:border-slate-700 pt-4">
                        {(plan.features || []).map((feature, idx) => (
                          <div key={idx} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                            <span className="shrink-0 text-emerald-600">✓</span>
                            <span>{getPlanFeatureLabel(feature, t, i18n.language)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: INDEPENDENT PAYG CREDIT PACKS */}
        {activeTab === 'packs' && (
          <div className="p-6 sm:p-8 space-y-6">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>
                🪙 <strong>Crédits indépendants de votre abonnement :</strong> sans date d’expiration, utilisables même sur le forfait Gratuit, et consommés uniquement après vos crédits bonus et mensuels.
              </span>
            </div>

            {fetchingPacks ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-56 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
                ))}
              </div>
            ) : packs.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Aucun pack de crédits actif disponible pour le moment.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {packs.map((pack) => {
                  const unitPrice = pack.creditsAmount > 0 ? Math.round((pack.price / pack.creditsAmount) * 10) / 10 : 0;
                  return (
                    <div
                      key={pack.id}
                      className={`rounded-xl p-5 flex flex-col justify-between bg-white dark:bg-slate-800/80 border ${
                        pack.isPopular
                          ? 'border-2 border-indigo-600 shadow-md'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {pack.name.split('—')[0].trim()}
                          </span>
                          {pack.isPopular && (
                            <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                              ⭐ Populaire
                            </span>
                          )}
                        </div>

                        <div className="mt-3 flex items-baseline gap-1.5">
                          <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                            {pack.creditsAmount.toLocaleString('fr-FR')}
                          </span>
                          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            crédits
                          </span>
                        </div>

                        <div className="mt-2 flex items-baseline justify-between border-t border-slate-100 dark:border-slate-700 pt-3">
                          <span className="text-lg font-bold text-indigo-700 dark:text-indigo-400 tabular-nums">
                            {formatCurrency(pack.price, pack.currency || 'XOF', i18n.language)}
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            ~{unitPrice} FCFA/cr
                          </span>
                        </div>

                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-3 leading-relaxed">
                          {pack.description}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleBuyPack(pack)}
                        disabled={isLoading !== null}
                        className={`mt-5 w-full py-2.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                          pack.isPopular
                            ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                            : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900'
                        }`}
                      >
                        {isLoading === pack.id ? '⏳ Redirection Moneroo...' : '🛒 Acheter ce pack'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="px-6 sm:px-8 pb-6 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-4">
          🛡️ Paiements sécurisés par Moneroo (Wave, Orange Money, MTN MoMo, Cartes bancaires). Activation automatique après confirmation serveur.
        </div>
      </div>
    </div>
  );
};
