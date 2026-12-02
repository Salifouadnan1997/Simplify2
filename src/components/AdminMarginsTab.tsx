import React, { useEffect, useState } from "react";
import { authService, requestSessionReauth } from "../lib/authService";

type PeriodDays = 7 | 30 | 90 | 0;

interface MarginsAnalyticsSnapshot {
  periodDays: PeriodDays;
  generatedAt: string;
  usdToXofRate: number;
  summary: {
    confirmedRevenueXof: number;
    subscriptionRevenueXof: number;
    packRevenueXof: number;
    confirmedPaymentsCount: number;
    totalOperations: number;
    succeededOperations: number;
    failedOrRefundedOperations: number;
    pendingReconciliationOperations: number;
    totalPromptTokens: number;
    totalCompletionTokens: number;
    totalTokens: number;
    creditsDebitedGross: number;
    creditsRefunded: number;
    creditsConsumedNet: number;
    estimatedProviderCostUsd: number;
    estimatedProviderCostXof: number;
    estimatedGrossMarginXof: number;
    estimatedGrossMarginPct: number | null;
    avgCostPerOperationUsd: number;
    effectiveRevenuePerCreditXof: number | null;
  };
  bucketBreakdown: Array<{
    bucket: "bonus" | "subscription" | "purchased";
    debited: number;
    granted: number;
    refunded: number;
  }>;
  byModule: Array<{
    moduleCode: string;
    operations: number;
    succeeded: number;
    pendingReconciliation: number;
    netCredits: number;
    totalTokens: number;
    costUsd: number;
    costXof: number;
  }>;
  byProvider: Array<{
    providerCode: string;
    operations: number;
    succeeded: number;
    netCredits: number;
    totalTokens: number;
    costUsd: number;
    costXof: number;
  }>;
  byCapability: Array<{
    capabilityCode: string;
    moduleCode: string;
    operations: number;
    succeeded: number;
    refunded: number;
    pendingReconciliation: number;
    netCredits: number;
    totalTokens: number;
    costUsd: number;
    costXof: number;
  }>;
  dailySeries: Array<{
    date: string;
    operations: number;
    netCredits: number;
    costUsd: number;
    costXof: number;
    revenueXof: number;
  }>;
}

const PERIOD_OPTIONS: Array<{ value: PeriodDays; label: string }> = [
  { value: 7, label: "7 jours" },
  { value: 30, label: "30 jours" },
  { value: 90, label: "90 jours" },
  { value: 0, label: "Tout" },
];

const MODULE_LABELS: Record<string, string> = {
  ai_assistant: "Assistant IA & Rédaction",
  pdf_analysis: "Analyse PDF & Tableaux",
  ai_media: "Couvertures & Médias IA",
  ocr_studio: "OCR & Manuscrit IA",
  audio_studio: "Transcription Audio IA",
  studio_documentaire: "Studio Documentaire",
};

const PROVIDER_LABELS: Record<string, string> = {
  google_gemini: "Google Gemini",
  gemini: "Google Gemini",
  openai: "OpenAI",
  unspecified: "Non spécifié",
};

const BUCKET_LABELS: Record<"bonus" | "subscription" | "purchased", { label: string; emoji: string; barClass: string }> = {
  bonus: { label: "Bonus bienvenue", emoji: "🎁", barClass: "bg-amber-500" },
  subscription: { label: "Abonnement mensuel", emoji: "📅", barClass: "bg-indigo-600" },
  purchased: { label: "Packs PAYG", emoji: "💎", barClass: "bg-emerald-600" },
};

function formatXof(value: number): string {
  return `${Math.round(value).toLocaleString("fr-FR")} FCFA`;
}

function formatUsd(value: number): string {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`;
}

export default function AdminMarginsTab() {
  const [periodDays, setPeriodDays] = useState<PeriodDays>(30);
  const [data, setData] = useState<MarginsAnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [exportingCsv, setExportingCsv] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = async (days: PeriodDays) => {
    setLoading(true);
    setError(null);
    try {
      const token = (await authService.getFreshToken()) || authService.getToken();
      if (!token) {
        throw new Error("Authentification requise. Veuillez vous reconnecter pour consulter les coûts et marges IA.");
      }
      const res = await fetch(`/api/monetization/analytics/margins?days=${days}`, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.analytics) {
        throw new Error(json.error || "Impossible de charger les statistiques de marges IA.");
      }
      setData(json.analytics);
    } catch (err: any) {
      setError(err?.message || "Erreur lors du chargement des marges IA.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAnalytics(periodDays);
  }, [periodDays]);

  const handleExportCsv = async () => {
    setExportingCsv(true);
    setError(null);
    try {
      const token = (await authService.getFreshToken()) || authService.getToken();
      if (!token) {
        throw new Error("Authentification requise. Veuillez vous reconnecter pour exporter le CSV.");
      }
      const res = await fetch(`/api/monetization/exports/csv?type=margins&days=${periodDays}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Impossible de générer l'export CSV des marges.");
      }
      const blob = await res.blob();
      const dateStamp = new Date().toISOString().slice(0, 10);
      const periodTag = periodDays === 0 ? "all" : `${periodDays}j`;
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `simplify-monetization-margins-${periodTag}-${dateStamp}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.message || "Erreur lors de l'export CSV.");
    } finally {
      setExportingCsv(false);
    }
  };

  const totalBucketDebited =
    data?.bucketBreakdown.reduce((acc, item) => acc + item.debited, 0) || 0;

  return (
    <div className="space-y-6">
      {/* Header & Period Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <span>📈</span>
            <span>Coûts IA, Consommation & Marges</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Suivi temps réel des coûts fournisseurs estimés face aux crédits consommés et aux revenus encaissés.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-1 rounded-lg border border-slate-200">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPeriodDays(opt.value)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  periodDays === opt.value
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={exportingCsv}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
          >
            {exportingCsv ? "⏳ Export..." : "📥 Export CSV"}
          </button>
          <button
            type="button"
            onClick={() => void loadAnalytics(periodDays)}
            disabled={loading}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            🔄 Actualiser
          </button>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-sm text-rose-800 font-medium">
            ⚠️ {error}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAnalytics(periodDays)}
              className="px-3 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 cursor-pointer"
            >
              Réessayer
            </button>
            {(error.toLowerCase().includes("authentification") ||
              error.toLowerCase().includes("jeton") ||
              error.toLowerCase().includes("session") ||
              error.toLowerCase().includes("reconnecter")) && (
              <button
                type="button"
                onClick={() => requestSessionReauth(error)}
                className="px-3 py-1.5 text-xs font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                🔑 Se reconnecter
              </button>
            )}
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !data && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="bg-white border border-slate-200 rounded-xl p-5 animate-pulse space-y-3"
            >
              <div className="h-3 bg-slate-200 rounded w-1/2" />
              <div className="h-7 bg-slate-200 rounded w-3/4" />
              <div className="h-3 bg-slate-100 rounded w-2/3" />
            </div>
          ))}
        </div>
      )}

      {data && (
        <>
          {/* KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
                <span>Revenus confirmés</span>
                <span>💳</span>
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
                {formatXof(data.summary.confirmedRevenueXof)}
              </div>
              <div className="text-xs text-slate-500 mt-2 space-y-0.5 tabular-nums">
                <div>Abo : {formatXof(data.summary.subscriptionRevenueXof)}</div>
                <div>Packs : {formatXof(data.summary.packRevenueXof)} ({data.summary.confirmedPaymentsCount} paiements)</div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
                <span>Coût fournisseurs IA</span>
                <span>⚡</span>
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
                {formatUsd(data.summary.estimatedProviderCostUsd)}
              </div>
              <div className="text-xs text-slate-500 mt-2 space-y-0.5 tabular-nums">
                <div>≈ {formatXof(data.summary.estimatedProviderCostXof)} (1$ = {data.usdToXofRate} FCFA)</div>
                <div>{data.summary.totalTokens.toLocaleString("fr-FR")} tokens traités</div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
                <span>Crédits nets consommés</span>
                <span>🪙</span>
              </div>
              <div className="text-2xl font-bold text-indigo-700 mt-2 tabular-nums">
                {data.summary.creditsConsumedNet.toLocaleString("fr-FR")} cr
              </div>
              <div className="text-xs text-slate-500 mt-2 space-y-0.5 tabular-nums">
                <div>{data.summary.totalOperations.toLocaleString("fr-FR")} appels ({data.summary.succeededOperations} réussis)</div>
                <div>{data.summary.creditsRefunded} cr remboursés · {data.summary.pendingReconciliationOperations} en attente</div>
              </div>
            </div>

            <div className="bg-slate-900 text-white border border-slate-800 rounded-xl p-5 shadow-xs">
              <div className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                <span>Marge brute estimée</span>
                <span>📊</span>
              </div>
              <div
                className={`text-2xl font-bold mt-2 tabular-nums ${
                  data.summary.estimatedGrossMarginXof >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {formatXof(data.summary.estimatedGrossMarginXof)}
              </div>
              <div className="text-xs text-slate-300 mt-2 space-y-0.5 tabular-nums">
                <div>
                  Taux :{" "}
                  {data.summary.estimatedGrossMarginPct !== null
                    ? `${data.summary.estimatedGrossMarginPct}%`
                    : "En attente de revenus"}
                </div>
                <div>
                  Coût moy./appel : {formatUsd(data.summary.avgCostPerOperationUsd)}
                </div>
              </div>
            </div>
          </div>

          {/* Bucket Distribution */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                💼 Répartition des crédits par compartiment (Bonus → Abonnement → Packs PAYG)
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                Total débité : {totalBucketDebited.toLocaleString("fr-FR")} crédits
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {data.bucketBreakdown.map((item) => {
                const meta = BUCKET_LABELS[item.bucket];
                const pct =
                  totalBucketDebited > 0 ? Math.round((item.debited / totalBucketDebited) * 100) : 0;
                return (
                  <div
                    key={item.bucket}
                    className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                      <span>
                        {meta.emoji} {meta.label}
                      </span>
                      <span className="tabular-nums text-slate-500">{pct}%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${meta.barClass} transition-all`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums pt-1">
                      <span>Débités : <strong>{item.debited}</strong></span>
                      <span>Attribués : <strong>{item.granted}</strong></span>
                      <span>Remb. : <strong>{item.refunded}</strong></span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Empty State if zero operations */}
          {data.summary.totalOperations === 0 ? (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-8 text-center space-y-2">
              <div className="text-3xl">📭</div>
              <h3 className="text-sm font-bold text-slate-800">
                Aucune opération IA enregistrée sur cette période
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Dès que les utilisateurs lanceront des générations (Assistant IA, PDF, OCR, Audio ou Studio Documentaire), les coûts fournisseurs, tokens et marges apparaîtront ici automatiquement.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* By Module Table */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
                <h3 className="text-sm font-bold text-slate-900">🧩 Coûts par module</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3 font-semibold">Module</th>
                        <th className="py-2 px-2 font-semibold text-right">Appels</th>
                        <th className="py-2 px-2 font-semibold text-right">Crédits</th>
                        <th className="py-2 px-2 font-semibold text-right">Coût USD</th>
                        <th className="py-2 pl-2 font-semibold text-right">Coût FCFA</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {data.byModule.map((m) => (
                        <tr key={m.moduleCode} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-3 font-medium text-slate-800">
                            {MODULE_LABELS[m.moduleCode] || m.moduleCode}
                          </td>
                          <td className="py-2.5 px-2 text-right text-slate-600">{m.operations}</td>
                          <td className="py-2.5 px-2 text-right font-semibold text-indigo-700">{m.netCredits}</td>
                          <td className="py-2.5 px-2 text-right text-slate-700">{formatUsd(m.costUsd)}</td>
                          <td className="py-2.5 pl-2 text-right font-medium text-slate-900">{formatXof(m.costXof)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* By Provider Table */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
                <h3 className="text-sm font-bold text-slate-900">🔌 Coûts par fournisseur IA</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3 font-semibold">Fournisseur</th>
                        <th className="py-2 px-2 font-semibold text-right">Appels</th>
                        <th className="py-2 px-2 font-semibold text-right">Tokens</th>
                        <th className="py-2 px-2 font-semibold text-right">Coût USD</th>
                        <th className="py-2 pl-2 font-semibold text-right">Coût FCFA</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {data.byProvider.map((p) => (
                        <tr key={p.providerCode} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-3 font-medium text-slate-800">
                            {PROVIDER_LABELS[p.providerCode] || p.providerCode}
                          </td>
                          <td className="py-2.5 px-2 text-right text-slate-600">{p.operations}</td>
                          <td className="py-2.5 px-2 text-right text-slate-600">
                            {p.totalTokens.toLocaleString("fr-FR")}
                          </td>
                          <td className="py-2.5 px-2 text-right text-slate-700">{formatUsd(p.costUsd)}</td>
                          <td className="py-2.5 pl-2 text-right font-medium text-slate-900">{formatXof(p.costXof)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* By Capability Table (Full Width) */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3 lg:col-span-2">
                <h3 className="text-sm font-bold text-slate-900">⚙️ Détail par capacité IA</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3 font-semibold">Capacité</th>
                        <th className="py-2 px-2 font-semibold">Module</th>
                        <th className="py-2 px-2 font-semibold text-right">Appels</th>
                        <th className="py-2 px-2 font-semibold text-right">Réussis</th>
                        <th className="py-2 px-2 font-semibold text-right">En attente</th>
                        <th className="py-2 px-2 font-semibold text-right">Crédits nets</th>
                        <th className="py-2 px-2 font-semibold text-right">Tokens</th>
                        <th className="py-2 pl-2 font-semibold text-right">Coût estimé</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {data.byCapability.map((c) => (
                        <tr key={`${c.moduleCode}:${c.capabilityCode}`} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-3 font-mono text-slate-800">{c.capabilityCode}</td>
                          <td className="py-2.5 px-2 text-slate-600">
                            {MODULE_LABELS[c.moduleCode] || c.moduleCode}
                          </td>
                          <td className="py-2.5 px-2 text-right text-slate-700">{c.operations}</td>
                          <td className="py-2.5 px-2 text-right text-emerald-700 font-medium">{c.succeeded}</td>
                          <td className="py-2.5 px-2 text-right text-amber-700">{c.pendingReconciliation}</td>
                          <td className="py-2.5 px-2 text-right font-semibold text-indigo-700">{c.netCredits}</td>
                          <td className="py-2.5 px-2 text-right text-slate-600">
                            {c.totalTokens.toLocaleString("fr-FR")}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-medium text-slate-900">
                            {formatUsd(c.costUsd)} ({formatXof(c.costXof)})
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
