import React, { useEffect, useState } from "react";
import { authService, requestSessionReauth } from "../lib/authService";

type CheckStatus = "pass" | "warn" | "fail";
type PeriodDays = 7 | 30 | 90 | 0;
type ExportType = "margins" | "alerts" | "operations";

interface ReadinessCheckItem {
  key: string;
  title: string;
  category: "commercial" | "integrity" | "security" | "operations";
  status: CheckStatus;
  summary: string;
  details: string;
}

interface ProductionReadinessAudit {
  generatedAt: string;
  overallStatus: "ready" | "attention" | "action_required";
  score: {
    passed: number;
    warnings: number;
    failed: number;
    total: number;
  };
  metrics: {
    legacyPlansCount: number;
    canonicalPlansAligned: number;
    activePacksAligned: number;
    activeSubscriptionsCount: number;
    legacyCreditAccountsCount: number;
    totalLegacyCredits: number;
    syncedWalletsCount: number;
    unsyncedLegacyAccountsCount: number;
    walletDriftAccountsCount: number;
    freeCapabilitiesCount: number;
    paidCapabilitiesCount: number;
    pendingReconciliationCount: number;
    staleActiveOperationsCount: number;
    guardrailPoliciesCount: number;
    openAlertsCount: number;
    criticalOpenAlertsCount: number;
    suspendedScopesCount: number;
  };
  checks: ReadinessCheckItem[];
}

interface EmailConfigSummary {
  configured: boolean;
  hasConsumerKey: boolean;
  hasConsumerSecret: boolean;
  hasFrom: boolean;
  fromValidEmail?: boolean;
  fromEmail: string | null;
  fromDomain: string | null;
  region: "global" | "eu";
}

interface SenderDomainDnsCheckResult {
  domain: string | null;
  dkimHost: string | null;
  expectedDkimTarget: string;
  dkimVerified: boolean;
  cnameRecords: string[];
  dkimTxtPresent: boolean;
  spfPresent: boolean;
  checkedAt: string;
  error?: string;
}

interface EmailAuditLogRow {
  id: number;
  userId: number | null;
  recipientEmail: string;
  eventType: string;
  subject: string;
  referenceId: string | null;
  region: string;
  status: "sent" | "failed" | "skipped";
  providerMessageId: string | null;
  httpStatus: number | null;
  errorMessage: string | null;
  createdAt: string;
}

const PERIOD_OPTIONS: Array<{ value: PeriodDays; label: string }> = [
  { value: 7, label: "7 jours" },
  { value: 30, label: "30 jours" },
  { value: 90, label: "90 jours" },
  { value: 0, label: "Tout" },
];

const CATEGORY_LABELS: Record<ReadinessCheckItem["category"], string> = {
  commercial: "Commercial",
  integrity: "Données",
  security: "Sécurité",
  operations: "Exploitation",
};

export default function AdminReadinessTab() {
  const [audit, setAudit] = useState<ProductionReadinessAudit | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncingWallets, setSyncingWallets] = useState(false);
  const [exportPeriod, setExportPeriod] = useState<PeriodDays>(30);
  const [exportingType, setExportingType] = useState<ExportType | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // turboSMTP DKIM + Email Audit state
  const [emailConfig, setEmailConfig] = useState<EmailConfigSummary | null>(null);
  const [emailLogs, setEmailLogs] = useState<EmailAuditLogRow[]>([]);
  const [emailSummary, setEmailSummary] = useState<{
    total: number;
    sent: number;
    failed: number;
    last24hSent: number;
  } | null>(null);
  const [dnsCheck, setDnsCheck] = useState<SenderDomainDnsCheckResult | null>(null);
  const [dnsDomainInput, setDnsDomainInput] = useState("");
  const [checkingDns, setCheckingDns] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  const getAuthHeaders = async () => {
    const token = (await authService.getFreshToken()) || authService.getToken();
    if (!token) {
      throw new Error("Session expirée ou jeton d'authentification manquant. Veuillez vous reconnecter.");
    }
    return {
      Authorization: `Bearer ${token}`,
    };
  };

  const loadAudit = async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/monetization/readiness", {
        headers,
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.audit) {
        throw new Error(json.error || "Impossible de charger l'audit de conformité.");
      }
      setAudit(json.audit);
    } catch (err: any) {
      setError(err?.message || "Erreur lors du chargement de l'audit.");
    } finally {
      setLoading(false);
    }
  };

  const loadEmailDiagnostics = async (domainToCheck?: string) => {
    try {
      const headers = await getAuthHeaders();
      const [logsRes, dnsRes] = await Promise.all([
        fetch("/api/email/logs?limit=15", { headers, cache: "no-store" }),
        fetch(
          domainToCheck
            ? `/api/email/dns-status?domain=${encodeURIComponent(domainToCheck)}`
            : "/api/email/dns-status",
          { headers, cache: "no-store" }
        ),
      ]);
      const logsJson = await logsRes.json().catch(() => ({}));
      if (logsRes.ok && logsJson.ok) {
        if (logsJson.config) setEmailConfig(logsJson.config);
        if (logsJson.summary) setEmailSummary(logsJson.summary);
        if (Array.isArray(logsJson.logs)) setEmailLogs(logsJson.logs);
      }
      const dnsJson = await dnsRes.json().catch(() => ({}));
      if (dnsRes.ok && dnsJson.ok) {
        if (dnsJson.config) setEmailConfig(dnsJson.config);
        if (dnsJson.dns) {
          setDnsCheck(dnsJson.dns);
          if (!domainToCheck && dnsJson.dns.domain) {
            setDnsDomainInput(dnsJson.dns.domain);
          }
        }
      }
    } catch {
      // Non-blocking diagnostic fetch
    }
  };

  const handleCheckDns = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setCheckingDns(true);
    try {
      const headers = await getAuthHeaders();
      const target = dnsDomainInput.trim();
      const res = await fetch(
        target
          ? `/api/email/dns-status?domain=${encodeURIComponent(target)}`
          : "/api/email/dns-status",
        { headers, cache: "no-store" }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Vérification DNS impossible.");
      }
      if (json.config) setEmailConfig(json.config);
      setDnsCheck(json.dns || null);
      if (json.dns?.dkimVerified) {
        showToast("success", `DKIM vérifié pour ${json.dns.dkimHost} → pro.turbo-smtp.com`);
      } else if (json.dns?.error === "MISSING_SENDER_DOMAIN") {
        showToast("error", "Renseignez votre nom de domaine (ex. votre-domaine.com) pour tester le DKIM.");
      } else {
        showToast("error", `CNAME ${json.dns?.dkimHost || "turbo-smtp._domainkey"} pas encore détecté dans les DNS.`);
      }
    } catch (err: any) {
      showToast("error", err?.message || "Erreur lors de la vérification DNS.");
    } finally {
      setCheckingDns(false);
    }
  };

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/email/test", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Échec de l'envoi de l'e-mail de test.");
      }
      showToast("success", "E-mail de test turboSMTP envoyé vers votre adresse administrateur.");
      await loadEmailDiagnostics(dnsDomainInput.trim() || undefined);
    } catch (err: any) {
      showToast("error", err?.message || "Impossible d'envoyer l'e-mail de test.");
    } finally {
      setSendingTestEmail(false);
    }
  };

  useEffect(() => {
    void loadAudit();
    void loadEmailDiagnostics();
  }, []);

  const handleBatchWalletSync = async () => {
    setSyncingWallets(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/monetization/readiness/sync-wallets", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Échec de la synchronisation des portefeuilles.");
      }
      showToast(
        "success",
        `Synchronisation terminée : ${json.syncedCount} nouveau(x) portefeuille(s) initialisé(s), ${json.alreadySyncedCount} déjà synchronisé(s).`
      );
      await loadAudit();
    } catch (err: any) {
      showToast("error", err?.message || "Erreur lors de la synchronisation.");
    } finally {
      setSyncingWallets(false);
    }
  };

  const handleDownloadCsv = async (type: ExportType) => {
    setExportingType(type);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/monetization/exports/csv?type=${encodeURIComponent(type)}&days=${exportPeriod}`,
        { headers, cache: "no-store" }
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Impossible de télécharger l'export CSV.");
      }
      const blob = await res.blob();
      const dateStamp = new Date().toISOString().slice(0, 10);
      const periodTag = exportPeriod === 0 ? "all" : `${exportPeriod}j`;
      const filename = `simplify-monetization-${type}-${periodTag}-${dateStamp}.csv`;

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      showToast("success", `Export téléchargé : ${filename}`);
    } catch (err: any) {
      showToast("error", err?.message || "Erreur lors du téléchargement CSV.");
    } finally {
      setExportingType(null);
    }
  };

  const statusMeta =
    audit?.overallStatus === "ready"
      ? {
          emoji: "✅",
          label: "Prêt pour la production",
          bannerClass: "bg-emerald-50 border-emerald-200 text-emerald-950",
          scoreClass: "text-emerald-700",
        }
      : audit?.overallStatus === "attention"
        ? {
            emoji: "⚠️",
            label: "Opérationnel — Points d'attention",
            bannerClass: "bg-amber-50 border-amber-200 text-amber-950",
            scoreClass: "text-amber-700",
          }
        : {
            emoji: "🚨",
            label: "Action requise avant bascule",
            bannerClass: "bg-rose-50 border-rose-200 text-rose-950",
            scoreClass: "text-rose-700",
          };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <span>✅</span>
            <span>Conformité Production & Exports Comptables</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Audit temps réel des offres, portefeuilles, protections et exports CSV pour le suivi comptable.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAudit()}
            disabled={loading}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            🔄 Relancer l'audit
          </button>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium flex items-center justify-between gap-3 ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          <span>
            {toast.type === "success" ? "✅ " : "⚠️ "}
            {toast.text}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-rose-800 font-medium">⚠️ {error}</p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAudit()}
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
      {loading && !audit && (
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

      {audit && (
        <>
          {/* Global Status Banner */}
          <div className={`rounded-xl border p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${statusMeta.bannerClass}`}>
            <div className="space-y-1">
              <div className="text-sm font-extrabold flex items-center gap-2">
                <span className="text-lg">{statusMeta.emoji}</span>
                <span>{statusMeta.label}</span>
              </div>
              <p className="text-xs opacity-90 tabular-nums">
                {audit.score.passed} contrôle(s) validé(s) · {audit.score.warnings} point(s) d'attention ·{" "}
                {audit.score.failed} anomalie(s) critique(s) sur {audit.score.total} vérifications.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className={`text-2xl font-black tabular-nums ${statusMeta.scoreClass}`}>
                {audit.score.passed}/{audit.score.total}
              </div>
              {audit.metrics.unsyncedLegacyAccountsCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleBatchWalletSync()}
                  disabled={syncingWallets}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {syncingWallets
                    ? "⏳ Synchronisation..."
                    : `🔄 Synchroniser ${audit.metrics.unsyncedLegacyAccountsCount} portefeuille(s)`}
                </button>
              )}
            </div>
          </div>

          {/* Key Compliance KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <p className="text-xs font-semibold text-slate-500">💳 Catalogue commercial</p>
              <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {audit.metrics.canonicalPlansAligned}/5 · {audit.metrics.activePacksAligned}/4
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                Offres & packs PAYG ({audit.metrics.legacyPlansCount} plans totaux)
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <p className="text-xs font-semibold text-slate-500">🆓 Outils gratuits protégés</p>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
                {audit.metrics.freeCapabilitiesCount}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                face à {audit.metrics.paidCapabilitiesCount} capacité(s) monétisée(s)
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <p className="text-xs font-semibold text-slate-500">👛 Parité portefeuilles</p>
              <p className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">
                {audit.metrics.syncedWalletsCount}/{audit.metrics.legacyCreditAccountsCount}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {audit.metrics.totalLegacyCredits.toLocaleString("fr-FR")} crédits · {audit.metrics.walletDriftAccountsCount} écart(s)
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <p className="text-xs font-semibold text-slate-500">🛡️ Exploitation & alertes</p>
              <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {audit.metrics.openAlertsCount} alerte(s)
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {audit.metrics.pendingReconciliationCount} réconciliation(s) · {audit.metrics.suspendedScopesCount} suspension(s)
              </p>
            </div>
          </div>

          {/* Accounting CSV Export Section */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span>📥</span>
                  <span>Exports comptables & rapports mensuels (CSV)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Fichiers UTF-8 compatibles Excel et LibreOffice, protégés contre l'injection de formules.
                </p>
              </div>
              <div className="inline-flex bg-white p-1 rounded-lg border border-slate-200 self-start">
                {PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setExportPeriod(opt.value)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      exportPeriod === opt.value
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">📊 Marges, coûts & revenus</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Synthèse globale, série journalière, détail par fournisseur IA et par fonctionnalité.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDownloadCsv("margins")}
                  disabled={exportingType !== null}
                  className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {exportingType === "margins" ? "⏳ Génération..." : "📥 Télécharger Marges CSV"}
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">🛡️ Alertes & suspensions</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Historique complet des alertes budgétaires, anomalies détectées, acquittements et résolutions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDownloadCsv("alerts")}
                  disabled={exportingType !== null}
                  className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {exportingType === "alerts" ? "⏳ Génération..." : "📥 Télécharger Alertes CSV"}
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">🧾 Journal opérations & remboursements</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Grand livre des appels IA, crédits débités, remboursements automatiques, tokens et coûts USD.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDownloadCsv("operations")}
                  disabled={exportingType !== null}
                  className="w-full py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {exportingType === "operations" ? "⏳ Génération..." : "📥 Télécharger Journal CSV"}
                </button>
              </div>
            </div>
          </div>

          {/* 8-Point Detailed Compliance Checklist */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">
                📋 Contrôles de conformité ({audit.checks.length})
              </h3>
              <span className="text-[11px] text-slate-500 tabular-nums">
                Mis à jour le {new Date(audit.generatedAt).toLocaleString("fr-FR")}
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {audit.checks.map((item) => {
                const icon = item.status === "pass" ? "✅" : item.status === "warn" ? "⚠️" : "❌";
                const summaryColor =
                  item.status === "pass"
                    ? "text-emerald-700"
                    : item.status === "warn"
                      ? "text-amber-700"
                      : "text-rose-700";

                return (
                  <div
                    key={item.key}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="text-base leading-none mt-0.5 shrink-0">{icon}</span>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-slate-900">{item.title}</p>
                          <span className="text-[11px] font-semibold text-slate-500">
                            · {CATEGORY_LABELS[item.category]}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">{item.details}</p>
                      </div>
                    </div>
                    <div className={`text-xs font-bold shrink-0 sm:text-right tabular-nums ${summaryColor}`}>
                      {item.summary}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* turboSMTP DKIM DNS Verification & Email Delivery Audit */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span>✉️</span>
                  <span>E-mails transactionnels & DKIM (turboSMTP)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Vérification de la délivrabilité serveur, du CNAME DKIM (<code className="text-slate-700">turbo-smtp._domainkey → pro.turbo-smtp.com</code>) et du journal d'envoi.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSendTestEmail()}
                  disabled={sendingTestEmail || !emailConfig?.configured}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {sendingTestEmail ? "⏳ Envoi du test..." : "✉️ Envoyer un e-mail de test"}
                </button>
              </div>
            </div>

            {/* Config Flags Summary */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-lg p-3">
                <p className="text-[11px] font-semibold text-slate-500">🔑 Consumer Key</p>
                <p className={`text-xs font-bold mt-1 ${emailConfig?.hasConsumerKey ? "text-emerald-700" : "text-amber-700"}`}>
                  {emailConfig?.hasConsumerKey ? "✅ Configurée" : "⚠️ À renseigner"}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-3">
                <p className="text-[11px] font-semibold text-slate-500">🔐 Consumer Secret</p>
                <p className={`text-xs font-bold mt-1 ${emailConfig?.hasConsumerSecret ? "text-emerald-700" : "text-amber-700"}`}>
                  {emailConfig?.hasConsumerSecret ? "✅ Configuré" : "⚠️ À renseigner"}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-3">
                <p className="text-[11px] font-semibold text-slate-500">📧 Expéditeur (FROM)</p>
                <p
                  className={`text-xs font-bold mt-1 truncate ${
                    emailConfig?.fromValidEmail
                      ? "text-emerald-700"
                      : "text-amber-700"
                  }`}
                  title={emailConfig?.fromEmail || undefined}
                >
                  {emailConfig?.fromValidEmail && emailConfig?.fromEmail
                    ? `✅ ${emailConfig.fromEmail}`
                    : emailConfig?.hasFrom
                      ? `⚠️ Format invalide (${emailConfig.fromEmail}) — e-mail complet requis`
                      : "⚠️ À renseigner"}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-3">
                <p className="text-[11px] font-semibold text-slate-500">🌍 Région API</p>
                <p className="text-xs font-bold mt-1 text-slate-800">
                  {emailConfig?.region === "eu" ? "🇪🇺 Europe (api.eu.turbo-smtp.com)" : "🌐 Global (api.turbo-smtp.com)"}
                </p>
              </div>
            </div>

            {/* Live DKIM & SPF Checker */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <form onSubmit={(e) => void handleCheckDns(e)} className="flex flex-col sm:flex-row gap-2 sm:items-center">
                <label className="text-xs font-bold text-slate-700 shrink-0">
                  🌐 Vérifier le domaine DKIM :
                </label>
                <input
                  type="text"
                  value={dnsDomainInput}
                  onChange={(e) => setDnsDomainInput(e.target.value)}
                  placeholder="ex. votre-domaine.com"
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={checkingDns}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {checkingDns ? "⏳ Vérification DNS..." : "🔍 Tester DKIM & SPF"}
                </button>
              </form>

              {dnsCheck && dnsCheck.domain && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div className={`rounded-lg border p-3 ${dnsCheck.dkimVerified ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}>
                    <p className="text-xs font-bold text-slate-900">
                      {dnsCheck.dkimVerified ? "✅ DKIM validé (CNAME actif)" : "⏳ Propagation DKIM en attente"}
                    </p>
                    <p className="text-[11px] text-slate-600 mt-1 break-all">
                      Hôte : <code>{dnsCheck.dkimHost}</code> → Cible attendue : <code>{dnsCheck.expectedDkimTarget}</code>
                    </p>
                    {dnsCheck.cnameRecords.length > 0 && (
                      <p className="text-[11px] text-emerald-700 mt-1 break-all">
                        CNAME détecté : <code>{dnsCheck.cnameRecords.join(", ")}</code>
                      </p>
                    )}
                  </div>
                  <div className={`rounded-lg border p-3 ${dnsCheck.spfPresent ? "bg-emerald-50 border-emerald-200" : "bg-slate-50 border-slate-200"}`}>
                    <p className="text-xs font-bold text-slate-900">
                      {dnsCheck.spfPresent ? "✅ Enregistrement SPF détecté" : "ℹ️ SPF non détecté ou optionnel"}
                    </p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      Domaine contrôlé : <strong>{dnsCheck.domain}</strong> · Vérifié à {new Date(dnsCheck.checkedAt).toLocaleTimeString("fr-FR")}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Recent Audit Logs */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 min-w-0">
                  📬 Journal récent des e-mails ({emailSummary ? `${emailSummary.sent} envoyés · ${emailSummary.failed} échecs` : "0"})
                </span>
                <button
                  type="button"
                  onClick={() => void loadEmailDiagnostics(dnsDomainInput.trim() || undefined)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  🔄 Actualiser
                </button>
              </div>
              {emailLogs.length === 0 ? (
                <div className="p-4 text-xs text-slate-500 text-center">
                  Aucun e-mail enregistré pour le moment.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                  {emailLogs.map((log) => (
                    <div key={log.id} className="px-4 py-3 flex flex-col gap-1.5 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 sm:gap-3">
                        <p className="font-semibold text-slate-800 break-words leading-snug">
                          {log.status === "sent" ? "✅" : log.status === "failed" ? "❌" : "⏭️"} {log.subject}
                        </p>
                        <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                          {new Date(log.createdAt).toLocaleString("fr-FR")}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 break-all leading-relaxed">
                        {log.recipientEmail} · {log.eventType} · {log.region.toUpperCase()}
                      </p>
                      {log.errorMessage && (
                        <div className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[11px] text-rose-800 leading-relaxed break-words whitespace-pre-wrap">
                          ⚠️ {log.errorMessage}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
