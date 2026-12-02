import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getPlanName, getPlanFeatureLabel, formatCurrency } from "../i18n";
import { authService } from "../lib/authService";

interface MonerooPanelProps {
  currentPlan: string;
  onUpgradeSuccess: (planName: string) => void;
}

interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  currency?: string;
  period?: string;
  billingPeriod?: string;
  features: string[];
}

export default function MonerooPanel({ currentPlan }: MonerooPanelProps) {
  const { t, i18n } = useTranslation();
  const [loadingPlanId, setLoadingPlanId] = useState<string | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const fetchPlans = async () => {
      try {
        const response = await fetch("/api/plans", { cache: "no-store" });
        if (!response.ok) {
          throw new Error("Impossible de charger les forfaits disponibles.");
        }
        const data = await response.json();
        if (mounted && Array.isArray(data)) {
          const order: Record<string, number> = { essentiel: 1, pro: 2, business: 3 };
          const cleaned = data
            .filter((p: any) => {
              const id = String(p.id || '').toLowerCase();
              if (id.startsWith('plan_test_') || id.startsWith('plan_custom_') || id.startsWith('plan_vip_')) {
                return false;
              }
              return Number(p.price) > 0 && p.billingPeriod !== 'custom';
            })
            .sort((a: any, b: any) => {
              const ra = order[String(a.id || '').toLowerCase()] ?? 50;
              const rb = order[String(b.id || '').toLowerCase()] ?? 50;
              return ra !== rb ? ra - rb : Number(a.price || 0) - Number(b.price || 0);
            });
          setPlans(cleaned);
        }
      } catch (err: any) {
        if (mounted) {
          setErrorMessage(err?.message || "Impossible de charger les forfaits.");
        }
      } finally {
        if (mounted) setLoadingPlans(false);
      }
    };
    fetchPlans();
    return () => {
      mounted = false;
    };
  }, []);

  const handleUpgradeClick = async (plan: SubscriptionPlan) => {
    setErrorMessage(null);
    const token = await authService.getFreshToken();
    if (!token || token === "guest-local-session" || token.startsWith("guest-")) {
      setErrorMessage("Veuillez vous connecter à votre compte avant de souscrire à un forfait.");
      return;
    }

    setLoadingPlanId(plan.id);
    try {
      const user = await authService.getCurrentUser();
      const response = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          planId: plan.id,
          firstName: user?.email ? user.email.split("@")[0] : t("shell.userDefault"),
          lastName: "Simplify",
          returnUrl: `${window.location.origin}/?monerooPaymentStatus=pending&plan=${encodeURIComponent(plan.id)}`,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || "Impossible d'initialiser le paiement.");
      }

      const checkoutUrl = data?.data?.checkout_url || data?.checkoutUrl;
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
      } else {
        throw new Error("L'URL de paiement n'a pas été renvoyée par le serveur.");
      }
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err?.message || "Erreur lors de l'initialisation du paiement.");
    } finally {
      setLoadingPlanId(null);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      <div className="text-center space-y-2 mb-6">
        <h2 className="text-xl font-bold text-slate-950 uppercase tracking-tight flex items-center justify-center gap-2">
          <span>💳</span>
          <span>Forfaits & Facturation</span>
        </h2>
        <p className="text-xs text-slate-500 uppercase tracking-wide max-w-lg mx-auto">
          Gérez votre forfait. Les transactions sont sécurisées de bout en bout par la passerelle de paiement Moneroo.io.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("open-payg-packs"))}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
          >
            🪙 Acheter un pack de crédits PAYG (sans abonnement)
          </button>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="max-w-5xl mx-auto rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 flex items-center justify-between gap-3"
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

      {loadingPlans ? (
        <div className="max-w-5xl mx-auto rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
          ⏳ Chargement des forfaits disponibles...
        </div>
      ) : plans.length === 0 ? (
        <div className="max-w-5xl mx-auto rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
          ℹ️ Aucun forfait payant actif n&apos;est disponible pour le moment.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
          {plans.map((plan) => {
            const isPro = plan.id.toLowerCase() === "pro" || plan.name.toLowerCase() === "pro";
            const isCurrent =
              currentPlan.toLowerCase() === plan.id.toLowerCase() ||
              currentPlan.toLowerCase() === plan.name.toLowerCase();
            const periodLabel = plan.period || plan.billingPeriod || "mois";
            const isYearly =
              periodLabel.toLowerCase().includes("an") ||
              periodLabel.toLowerCase().includes("year");

            return (
              <div
                key={plan.id}
                className={`border rounded-xl p-6 flex flex-col relative shadow-sm transition-all ${
                  isPro
                    ? "border-2 border-blue-600 bg-blue-50/20"
                    : "border-slate-200 bg-white"
                }`}
              >
                {isPro && (
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-blue-600 text-white px-3 py-1 text-[10px] font-bold uppercase tracking-wider rounded-full">
                    ⭐ Le plus populaire
                  </div>
                )}
                <div className="mb-4">
                  <h3 className="text-lg font-bold text-slate-900 uppercase tracking-tight">
                    {getPlanName(plan.id || plan.name, t, i18n.language)}
                  </h3>
                  <div className="flex items-end mt-2">
                    <span className="text-3xl font-bold text-slate-900">
                      {formatCurrency(plan.price, plan.currency || "XOF", i18n.language)}
                    </span>
                    <span className="text-sm text-slate-500 mb-1 ml-1 font-bold">
                      /{isYearly ? t("pricing.year") : t("pricing.month")}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-2">
                    {t("pricing.subtitle")}
                  </p>
                </div>

                <div className="flex-1 space-y-3 mb-6">
                  {(plan.features || []).map((feature, idx) => (
                    <div key={idx} className="flex items-start space-x-2 text-xs text-slate-700">
                      <span className="shrink-0">✅</span>
                      <span>{getPlanFeatureLabel(feature, t, i18n.language)}</span>
                    </div>
                  ))}
                </div>

                {isCurrent ? (
                  <div className="py-2 bg-slate-200 text-slate-600 font-bold uppercase tracking-wider rounded-lg text-xs text-center border-b border-slate-300">
                    Forfait Actuel
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleUpgradeClick(plan)}
                    disabled={loadingPlanId !== null}
                    className={`w-full py-2.5 font-bold uppercase tracking-wider rounded-lg text-xs shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
                      isPro
                        ? "bg-blue-600 hover:bg-blue-700 text-white border-b border-blue-800"
                        : "bg-slate-800 hover:bg-slate-900 text-white border-b border-slate-950"
                    }`}
                  >
                    <span>{loadingPlanId === plan.id ? "⏳" : "🛒"}</span>
                    <span>
                      {loadingPlanId === plan.id ? "Initialisation..." : "S'abonner à Simplify"}
                    </span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="max-w-4xl mx-auto mt-8 bg-slate-50 border border-slate-200 rounded-xl p-3 text-[10px] font-mono uppercase text-slate-500 flex items-center justify-between">
        <span className="font-bold text-slate-700 flex items-center gap-1.5">
          <span>🛡️</span>
          <span>Sécurisé par Moneroo :</span>
        </span>
        <div className="flex items-center space-x-2 font-bold text-slate-600">
          <span>Wave</span>
          <span>•</span>
          <span>Orange Money</span>
          <span>•</span>
          <span>MTN MoMo</span>
        </div>
      </div>
    </div>
  );
}
