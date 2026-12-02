import React, { useEffect, useState } from "react";
import { authService, requestSessionReauth } from "../lib/authService";

type ScopeType = "global" | "plan" | "provider" | "capability";

interface GuardrailPolicy {
  id: number;
  scopeType: ScopeType;
  scopeKey: string;
  displayName: string;
  dailyUserOpsLimit: number | null;
  dailyUserCreditsLimit: number | null;
  maxConcurrentUserOps: number | null;
  dailyProviderBudgetUsd: number | null;
  dailyProviderOpsLimit: number | null;
  alertThresholdPct: number;
  autoSuspendOnBudget: boolean;
  autoSuspendErrorRatePct: number;
  isSuspended: boolean;
  suspendedReason: string | null;
  autoResumeAt: string | null;
  updatedByEmail: string | null;
}

interface ProviderBudgetStatus {
  providerCode: string;
  displayName: string;
  isSuspended: boolean;
  suspendedReason: string | null;
  autoResumeAt: string | null;
  opsToday: number;
  failedToday: number;
  dailyOpsLimit: number | null;
  spentUsdToday: number;
  budgetUsdDaily: number | null;
  alertThresholdPct: number;
  autoSuspendOnBudget: boolean;
  pctUsed: number;
}

interface GuardrailAlert {
  id: number;
  severity: "info" | "warning" | "critical";
  category: string;
  scopeType: string;
  scopeKey: string;
  title: string;
  message: string;
  status: "open" | "acknowledged" | "resolved";
  acknowledgedBy: string | null;
  createdAt: string;
}

interface GuardrailsOverview {
  generatedAt: string;
  utcDay: string;
  activeInFlightOps: number;
  openAlertsCount: number;
  criticalOpenCount: number;
  suspendedCount: number;
  providerBudgets: ProviderBudgetStatus[];
  policies: GuardrailPolicy[];
  alerts: GuardrailAlert[];
}

interface PolicyDraft {
  dailyUserOpsLimit: string;
  dailyUserCreditsLimit: string;
  maxConcurrentUserOps: string;
  dailyProviderBudgetUsd: string;
  dailyProviderOpsLimit: string;
  alertThresholdPct: string;
  autoSuspendOnBudget: boolean;
}

const SCOPE_LABELS: Record<ScopeType, string> = {
  global: "🌍 Global",
  provider: "🔌 Fournisseur",
  plan: "💳 Offre",
  capability: "⚙️ Capacité",
};

interface AdminGuardrailsTabProps {
  onAlertsChanged?: (summary: { openAlertsCount: number; criticalOpenCount: number; suspendedCount: number }) => void;
}

export default function AdminGuardrailsTab({ onAlertsChanged }: AdminGuardrailsTabProps) {
  const [overview, setOverview] = useState<GuardrailsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<PolicyDraft | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState<boolean>(false);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const getAuthHeaders = async () => {
    const token = (await authService.getFreshToken()) || authService.getToken();
    if (!token) {
      throw new Error("Authentification requise : jeton manquant. Veuillez vous reconnecter.");
    }
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };
  };

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/monetization/guardrails", { headers, cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.overview) {
        throw new Error(json.error || "Impossible de charger les garde-fous et alertes.");
      }
      setOverview(json.overview);
      onAlertsChanged?.({
        openAlertsCount: json.overview.openAlertsCount,
        criticalOpenCount: json.overview.criticalOpenCount,
        suspendedCount: json.overview.suspendedCount,
      });
    } catch (err: any) {
      setError(err?.message || "Erreur lors du chargement des garde-fous.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const startEditing = (p: GuardrailPolicy) => {
    const key = `${p.scopeType}:${p.scopeKey}`;
    setEditingKey(key);
    setDraft({
      dailyUserOpsLimit: p.dailyUserOpsLimit !== null ? String(p.dailyUserOpsLimit) : "",
      dailyUserCreditsLimit: p.dailyUserCreditsLimit !== null ? String(p.dailyUserCreditsLimit) : "",
      maxConcurrentUserOps: p.maxConcurrentUserOps !== null ? String(p.maxConcurrentUserOps) : "",
      dailyProviderBudgetUsd: p.dailyProviderBudgetUsd !== null ? String(p.dailyProviderBudgetUsd) : "",
      dailyProviderOpsLimit: p.dailyProviderOpsLimit !== null ? String(p.dailyProviderOpsLimit) : "",
      alertThresholdPct: String(p.alertThresholdPct),
      autoSuspendOnBudget: p.autoSuspendOnBudget,
    });
  };

  const savePolicy = async (p: GuardrailPolicy) => {
    if (!draft) return;
    const key = `${p.scopeType}:${p.scopeKey}`;
    setSavingKey(key);
    try {
      const headers = await getAuthHeaders();
      const parseNumOrNull = (val: string) => {
        const trimmed = val.trim();
        if (!trimmed) return null;
        const n = Number(trimmed);
        return Number.isFinite(n) ? n : null;
      };

      const res = await fetch("/api/monetization/guardrails/policies", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          scopeType: p.scopeType,
          scopeKey: p.scopeKey,
          dailyUserOpsLimit: parseNumOrNull(draft.dailyUserOpsLimit),
          dailyUserCreditsLimit: parseNumOrNull(draft.dailyUserCreditsLimit),
          maxConcurrentUserOps: parseNumOrNull(draft.maxConcurrentUserOps),
          dailyProviderBudgetUsd: parseNumOrNull(draft.dailyProviderBudgetUsd),
          dailyProviderOpsLimit: parseNumOrNull(draft.dailyProviderOpsLimit),
          alertThresholdPct: Number(draft.alertThresholdPct) || 80,
          autoSuspendOnBudget: draft.autoSuspendOnBudget,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Échec de la mise à jour du plafond.");
      }
      setEditingKey(null);
      setDraft(null);
      showToast("success", `Plafonds mis à jour à chaud pour « ${p.displayName} ».`);
      await loadOverview();
    } catch (err: any) {
      showToast("error", err?.message || "Erreur lors de l’enregistrement.");
    } finally {
      setSavingKey(null);
    }
  };

  const toggleSuspension = async (
    scopeType: ScopeType,
    scopeKey: string,
    displayName: string,
    currentlySuspended: boolean
  ) => {
    const actionKey = `suspend:${scopeType}:${scopeKey}`;
    setBusyActionId(actionKey);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/monetization/guardrails/suspension", {
        method: "POST",
        headers,
        body: JSON.stringify({
          scopeType,
          scopeKey,
          suspended: !currentlySuspended,
          reason: !currentlySuspended
            ? `Suspension manuelle de sécurité activée pour ${displayName}.`
            : undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Impossible de modifier l’état de suspension.");
      }
      showToast(
        "success",
        !currentlySuspended
          ? `« ${displayName} » a été suspendu immédiatement.`
          : `« ${displayName} » a été réactivé.`
      );
      await loadOverview();
    } catch (err: any) {
      showToast("error", err?.message || "Erreur lors du changement d’état.");
    } finally {
      setBusyActionId(null);
    }
  };

  const updateAlert = async (alertId: number, status: "acknowledged" | "resolved") => {
    const actionKey = `alert:${alertId}:${status}`;
    setBusyActionId(actionKey);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/monetization/guardrails/alerts/${alertId}/status`, {
        method: "POST",
        headers,
        body: JSON.stringify({ status }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Impossible de mettre à jour l’alerte.");
      }
      showToast("success", status === "resolved" ? "Alerte marquée résolue." : "Alerte acquittée.");
      await loadOverview();
    } catch (err: any) {
      showToast("error", err?.message || "Erreur lors de la mise à jour de l’alerte.");
    } finally {
      setBusyActionId(null);
    }
  };

  const handleExportAlertsCsv = async () => {
    setExportingCsv(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/monetization/exports/csv?type=alerts&days=30", {
        headers: { Authorization: headers.Authorization },
        cache: "no-store",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Impossible d'exporter les alertes en CSV.");
      }
      const blob = await res.blob();
      const dateStamp = new Date().toISOString().slice(0, 10);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `simplify-monetization-alerts-30j-${dateStamp}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast("success", "Export CSV des alertes téléchargé.");
    } catch (err: any) {
      showToast("error", err?.message || "Erreur lors de l'export CSV des alertes.");
    } finally {
      setExportingCsv(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <span>🛡️</span>
            <span>Garde-fous Financiers, Budgets & Alertes IA</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Pilotage à chaud des plafonds journaliers, budgets fournisseurs USD, concurrence et suspensions automatiques.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleExportAlertsCsv()}
            disabled={exportingCsv}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
          >
            {exportingCsv ? "⏳ Export..." : "📥 Export alertes CSV"}
          </button>
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            🔄 Actualiser
          </button>
        </div>
      </div>

      {/* Feedback Toast */}
      {toast && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium border ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {toast.type === "success" ? "✅ " : "⚠️ "}
          {toast.text}
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-rose-800 font-medium">⚠️ {error}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadOverview()}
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
      {loading && !overview && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="bg-white border border-slate-200 rounded-xl p-5 animate-pulse space-y-3">
              <div className="h-3 bg-slate-200 rounded w-1/2" />
              <div className="h-7 bg-slate-200 rounded w-2/3" />
              <div className="h-2 bg-slate-100 rounded w-full" />
            </div>
          ))}
        </div>
      )}

      {overview && (
        <>
          {/* Live Status Summary Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">⚡ Opérations IA en cours</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {overview.activeInFlightOps}
              </div>
              <div className="text-xs text-slate-500 mt-1">Jour UTC : {overview.utcDay}</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">🔔 Alertes ouvertes</div>
              <div
                className={`text-2xl font-bold mt-1 tabular-nums ${
                  overview.openAlertsCount > 0 ? "text-amber-600" : "text-emerald-600"
                }`}
              >
                {overview.openAlertsCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Dont {overview.criticalOpenCount} critique(s)
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500">⛔ Services suspendus</div>
              <div
                className={`text-2xl font-bold mt-1 tabular-nums ${
                  overview.suspendedCount > 0 ? "text-rose-600" : "text-slate-900"
                }`}
              >
                {overview.suspendedCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {overview.suspendedCount === 0 ? "Tous les moteurs actifs" : "Intervention ou reprise auto"}
              </div>
            </div>

            <div className="bg-slate-900 text-white border border-slate-800 rounded-xl p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-300">🛡️ Politiques actives</div>
              <div className="text-2xl font-bold mt-1 tabular-nums">{overview.policies.length}</div>
              <div className="text-xs text-slate-400 mt-1">Outils gratuits toujours préservés</div>
            </div>
          </div>

          {/* Section 1: Provider Daily Budgets */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              🔌 Budgets journaliers fournisseurs (UTC)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {overview.providerBudgets.map((pb) => {
                const isWarning = pb.pctUsed >= pb.alertThresholdPct && pb.pctUsed < 100;
                const isOver = pb.pctUsed >= 100 || pb.isSuspended;
                const barColor = isOver
                  ? "bg-rose-600"
                  : isWarning
                    ? "bg-amber-500"
                    : "bg-emerald-600";
                const actionKey = `suspend:provider:${pb.providerCode}`;

                return (
                  <div
                    key={pb.providerCode}
                    className={`rounded-xl border p-4 space-y-3 ${
                      pb.isSuspended
                        ? "bg-rose-50/60 border-rose-300"
                        : isWarning
                          ? "bg-amber-50/50 border-amber-300"
                          : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                          <span>{pb.isSuspended ? "⛔" : isWarning ? "⚠️" : "🟢"}</span>
                          <span>{pb.displayName}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {pb.opsToday} appels aujourd’hui
                          {pb.dailyOpsLimit ? ` / ${pb.dailyOpsLimit}` : ""} · {pb.failedToday} échecs
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busyActionId === actionKey}
                        onClick={() =>
                          void toggleSuspension("provider", pb.providerCode, pb.displayName, pb.isSuspended)
                        }
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors disabled:opacity-50 ${
                          pb.isSuspended
                            ? "bg-emerald-600 text-white hover:bg-emerald-700"
                            : "bg-white border border-rose-300 text-rose-700 hover:bg-rose-50"
                        }`}
                      >
                        {pb.isSuspended ? "▶️ Réactiver" : "⏸️ Suspendre"}
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                        <span className="text-slate-700">
                          Dépensé : ${pb.spentUsdToday.toFixed(4)}
                          {pb.budgetUsdDaily !== null ? ` / $${pb.budgetUsdDaily.toFixed(2)}` : " (sans plafond USD)"}
                        </span>
                        <span className={isOver ? "text-rose-700" : isWarning ? "text-amber-700" : "text-slate-600"}>
                          {pb.pctUsed}% (alerte {pb.alertThresholdPct}%)
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${barColor} transition-all`}
                          style={{ width: `${Math.min(100, pb.pctUsed)}%` }}
                        />
                      </div>
                    </div>

                    {pb.isSuspended && pb.suspendedReason && (
                      <div className="text-xs text-rose-800 bg-rose-100/70 rounded-lg px-3 py-2">
                        <strong>Raison :</strong> {pb.suspendedReason}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 2: Guardrail Alerts Feed */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                🔔 Journal des alertes de sécurité & budgets
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {overview.alerts.length} entrée(s) récente(s)
              </span>
            </div>

            {overview.alerts.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-6 text-center space-y-1">
                <div className="text-2xl">✅</div>
                <div className="text-sm font-semibold text-slate-800">Aucune alerte déclenchée</div>
                <p className="text-xs text-slate-500">
                  Les alertes apparaîtront ici dès qu’un budget fournisseur atteindra 80 % ou qu’une anomalie sera détectée.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {overview.alerts.map((alert) => {
                  const severityIcon =
                    alert.severity === "critical" ? "🚨" : alert.severity === "warning" ? "⚠️" : "ℹ️";
                  const boxStyle =
                    alert.status === "resolved"
                      ? "bg-slate-50 border-slate-200 opacity-75"
                      : alert.severity === "critical"
                        ? "bg-rose-50 border-rose-200"
                        : alert.severity === "warning"
                          ? "bg-amber-50 border-amber-200"
                          : "bg-indigo-50/50 border-indigo-200";

                  return (
                    <div
                      key={alert.id}
                      className={`border rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${boxStyle}`}
                    >
                      <div className="space-y-1">
                        <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <span>{severityIcon}</span>
                          <span>{alert.title}</span>
                          <span className="font-normal text-slate-500">
                            · {new Date(alert.createdAt).toLocaleString("fr-FR")}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700">{alert.message}</p>
                        {alert.acknowledgedBy && (
                          <div className="text-[11px] text-slate-500">
                            Traité par {alert.acknowledgedBy} ({alert.status === "resolved" ? "Résolu" : "Acquitté"})
                          </div>
                        )}
                      </div>

                      {alert.status !== "resolved" && (
                        <div className="flex items-center gap-2 shrink-0">
                          {alert.status === "open" && (
                            <button
                              type="button"
                              disabled={busyActionId === `alert:${alert.id}:acknowledged`}
                              onClick={() => void updateAlert(alert.id, "acknowledged")}
                              className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 cursor-pointer"
                            >
                              Acquitter
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyActionId === `alert:${alert.id}:resolved`}
                            onClick={() => void updateAlert(alert.id, "resolved")}
                            className="px-2.5 py-1 text-xs font-semibold bg-slate-900 text-white rounded-md hover:bg-slate-800 cursor-pointer"
                          >
                            Résoudre
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 3: Dynamic Hot-Edit Guardrail Policies Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                🎛️ Pilotage dynamique des plafonds & budgets (sans redéploiement)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Ajustez les plafonds journaliers utilisateurs, la concurrence maximale et les budgets fournisseurs en temps réel.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Portée</th>
                    <th className="py-2 px-2 font-semibold text-right">Appels/jour</th>
                    <th className="py-2 px-2 font-semibold text-right">Crédits/jour</th>
                    <th className="py-2 px-2 font-semibold text-right">Concurrence</th>
                    <th className="py-2 px-2 font-semibold text-right">Budget USD/j</th>
                    <th className="py-2 px-2 font-semibold text-right">Seuil alerte</th>
                    <th className="py-2 pl-2 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {overview.policies.map((p) => {
                    const rowKey = `${p.scopeType}:${p.scopeKey}`;
                    const isEditing = editingKey === rowKey && draft !== null;

                    return (
                      <tr key={rowKey} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-slate-900">
                            {p.isSuspended ? "⛔ " : ""}
                            {p.displayName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {SCOPE_LABELS[p.scopeType]} · <span className="font-mono">{p.scopeKey}</span>
                          </div>
                        </td>

                        <td className="py-2.5 px-2 text-right">
                          {isEditing ? (
                            <input
                              type="number"
                              min={1}
                              value={p.scopeType === "provider" ? draft.dailyProviderOpsLimit : draft.dailyUserOpsLimit}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  ...(p.scopeType === "provider"
                                    ? { dailyProviderOpsLimit: e.target.value }
                                    : { dailyUserOpsLimit: e.target.value }),
                                })
                              }
                              className="w-20 px-2 py-1 border border-indigo-300 rounded text-right bg-white"
                            />
                          ) : (
                            <span className="text-slate-700">
                              {p.scopeType === "provider"
                                ? p.dailyProviderOpsLimit ?? "—"
                                : p.dailyUserOpsLimit ?? "—"}
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 text-right">
                          {isEditing && p.scopeType !== "provider" ? (
                            <input
                              type="number"
                              min={1}
                              value={draft.dailyUserCreditsLimit}
                              onChange={(e) => setDraft({ ...draft, dailyUserCreditsLimit: e.target.value })}
                              className="w-20 px-2 py-1 border border-indigo-300 rounded text-right bg-white"
                            />
                          ) : (
                            <span className="text-slate-700">{p.dailyUserCreditsLimit ?? "—"}</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 text-right">
                          {isEditing && p.scopeType !== "provider" ? (
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={draft.maxConcurrentUserOps}
                              onChange={(e) => setDraft({ ...draft, maxConcurrentUserOps: e.target.value })}
                              className="w-16 px-2 py-1 border border-indigo-300 rounded text-right bg-white"
                            />
                          ) : (
                            <span className="text-slate-700">{p.maxConcurrentUserOps ?? "—"}</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 text-right">
                          {isEditing && p.scopeType === "provider" ? (
                            <input
                              type="number"
                              step="0.5"
                              min={0.5}
                              value={draft.dailyProviderBudgetUsd}
                              onChange={(e) => setDraft({ ...draft, dailyProviderBudgetUsd: e.target.value })}
                              className="w-20 px-2 py-1 border border-indigo-300 rounded text-right bg-white"
                            />
                          ) : (
                            <span className="font-medium text-slate-800">
                              {p.dailyProviderBudgetUsd !== null ? `$${p.dailyProviderBudgetUsd.toFixed(2)}` : "—"}
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 text-right">
                          {isEditing ? (
                            <input
                              type="number"
                              min={10}
                              max={100}
                              value={draft.alertThresholdPct}
                              onChange={(e) => setDraft({ ...draft, alertThresholdPct: e.target.value })}
                              className="w-16 px-2 py-1 border border-indigo-300 rounded text-right bg-white"
                            />
                          ) : (
                            <span className="text-slate-600">{p.alertThresholdPct}%</span>
                          )}
                        </td>

                        <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingKey === rowKey}
                                onClick={() => void savePolicy(p)}
                                className="px-2.5 py-1 bg-indigo-600 text-white font-semibold rounded hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
                              >
                                💾 Enregistrer
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingKey(null);
                                  setDraft(null);
                                }}
                                className="px-2 py-1 bg-slate-100 text-slate-700 font-semibold rounded hover:bg-slate-200 cursor-pointer"
                              >
                                Annuler
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEditing(p)}
                                className="px-2.5 py-1 bg-white border border-slate-300 text-slate-700 font-semibold rounded hover:bg-slate-100 cursor-pointer"
                              >
                                ✏️ Modifier
                              </button>
                              {p.scopeType !== "plan" && (
                                <button
                                  type="button"
                                  disabled={busyActionId === `suspend:${rowKey}`}
                                  onClick={() =>
                                    void toggleSuspension(p.scopeType, p.scopeKey, p.displayName, p.isSuspended)
                                  }
                                  className={`px-2 py-1 font-semibold rounded cursor-pointer ${
                                    p.isSuspended
                                      ? "bg-emerald-600 text-white hover:bg-emerald-700"
                                      : "bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100"
                                  }`}
                                >
                                  {p.isSuspended ? "▶️" : "⏸️"}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
