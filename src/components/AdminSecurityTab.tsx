import React, { useCallback, useEffect, useState } from 'react';
import { authService, requestSessionReauth } from '../lib/authService';
import {
  adminFetchWithStepUp,
  clearAdminStepUpToken,
  setAdminStepUpToken,
} from '../lib/adminStepUp';

interface TwoFactorStatus {
  enrolled: boolean;
  pendingEnrollment: boolean;
  requiredByPolicy: boolean;
  verifiedInSession: boolean;
  stepUpActive: boolean;
  stepUpExpiresAt: string | null;
  lastVerifiedAt: string | null;
  backupCodesRemaining: number;
  currentSessionId: string | null;
  currentDeviceLabel: string;
  currentIpMasked: string;
}

interface SecurityPolicy {
  requireTwoFactorForPrimaryAdmins: boolean;
  requireTwoFactorForCollaborators: boolean;
  requireStepUpForSensitiveActions: boolean;
  stepUpTtlMinutes: number;
  alertOnNewDeviceOrIp: boolean;
}

interface AdminSessionItem {
  sessionId: string;
  userUid: string;
  email: string;
  actorType: string;
  ipMasked: string;
  deviceLabel: string;
  twoFactorVerifiedAt: string | null;
  stepUpExpiresAt: string | null;
  revoked: boolean;
  lastSeenAt: string;
  createdAt: string;
  isCurrent?: boolean;
}

interface SecurityEventItem {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  category: string;
  actorUid: string | null;
  actorEmail: string | null;
  actorType: string | null;
  ipAddress: string | null;
  deviceLabel: string | null;
  summary: string;
  acknowledged: boolean;
  acknowledgedBy: string | null;
  createdAt: string;
}

interface InfrastructureDiagnostics {
  postgresTls: {
    targetScope: 'local' | 'remote';
    mode: string;
    tlsActiveOnClient: boolean;
    rejectUnauthorized: boolean;
    hasCustomCa: boolean;
  };
  postgresRls: {
    forceModeEnabled: boolean;
    protectedTablesCount: number;
    existingTablesCount: number;
  };
  clamAv: {
    configured: boolean;
    target: string | null;
    failClosed: boolean;
    reachable?: boolean;
    pong?: string;
    error?: string;
  };
}

interface AdminSecurityTabProps {
  isPrimaryAdmin: boolean;
}

function formatFrDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminSecurityTab: React.FC<AdminSecurityTabProps> = ({ isPrimaryAdmin }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [selfStatus, setSelfStatus] = useState<TwoFactorStatus | null>(null);
  const [policy, setPolicy] = useState<SecurityPolicy | null>(null);
  const [sessions, setSessions] = useState<AdminSessionItem[]>([]);
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [summary, setSummary] = useState({
    openAlertsCount: 0,
    criticalAlertsCount: 0,
    activeSessionsCount: 0,
    enrolledAdminsCount: 0,
  });
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'warning' | 'info'>('all');
  const [infrastructure, setInfrastructure] = useState<InfrastructureDiagnostics | null>(null);

  // TOTP enrollment state
  const [setupData, setSetupData] = useState<{
    qrDataUrl: string;
    secretBase32: string;
  } | null>(null);
  const [enrollCode, setEnrollCode] = useState('');
  const [enrolling, setEnrolling] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Verify session / Step-up or disable 2FA
  const [verifyCode, setVerifyCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const getAuthHeaders = async () => {
    const token = (await authService.getFreshToken()) || authService.getToken();
    if (!token) {
      throw new Error("Session expirée : jeton d'authentification manquant. Veuillez vous reconnecter.");
    }
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  };

  const loadSecurityData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      if (isPrimaryAdmin) {
        const qs = severityFilter !== 'all' ? `?severity=${severityFilter}` : '';
        const res = await fetch(`/api/admin/security/dashboard${qs}`, {
          headers,
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Impossible de charger le centre de sécurité.');
        setSelfStatus(data.selfStatus || null);
        setPolicy(data.policy || null);
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
        setEvents(Array.isArray(data.events) ? data.events : []);
        if (data.summary) setSummary(data.summary);
        if (data.infrastructure) setInfrastructure(data.infrastructure);
      } else {
        const res = await fetch('/api/admin/security/status', {
          headers,
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Impossible de charger votre statut 2FA.');
        setSelfStatus(data.status || null);
      }
    } catch (err: any) {
      setError(err?.message || 'Erreur lors du chargement des paramètres de sécurité.');
    } finally {
      setLoading(false);
    }
  }, [isPrimaryAdmin, severityFilter]);

  useEffect(() => {
    void loadSecurityData();
  }, [loadSecurityData]);

  const handleStartEnroll = async () => {
    setBusyAction('setup');
    setError(null);
    setBackupCodes(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/security/2fa/setup', {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Impossible de générer la clé 2FA.');
      setSetupData({ qrDataUrl: data.qrDataUrl, secretBase32: data.secretBase32 });
      setEnrollCode('');
    } catch (err: any) {
      setError(err?.message || 'Erreur de configuration 2FA.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnrolling(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/security/2fa/verify-enroll', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: enrollCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Code 2FA invalide.');
      if (data.stepUpToken && data.stepUpExpiresAt) {
        setAdminStepUpToken(data.stepUpToken, data.stepUpExpiresAt);
      }
      setBackupCodes(Array.isArray(data.backupCodes) ? data.backupCodes : []);
      setSetupData(null);
      setEnrollCode('');
      showToast('Double authentification 2FA activée avec succès.');
      await loadSecurityData();
    } catch (err: any) {
      setError(err?.message || 'Échec de validation du code 2FA.');
    } finally {
      setEnrolling(false);
    }
  };

  const handleVerifySession = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('verify');
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/security/2fa/verify', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: verifyCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Code invalide.');
      if (data.stepUpToken && data.stepUpExpiresAt) {
        setAdminStepUpToken(data.stepUpToken, data.stepUpExpiresAt);
      }
      setVerifyCode('');
      showToast('Session vérifiée pour les opérations sensibles.');
      await loadSecurityData();
    } catch (err: any) {
      setError(err?.message || 'Impossible de vérifier le code.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('disable');
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/security/2fa/disable', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: disableCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Impossible de désactiver la 2FA.');
      clearAdminStepUpToken();
      setDisableCode('');
      setShowDisableForm(false);
      setBackupCodes(null);
      showToast('Double authentification 2FA désactivée.');
      await loadSecurityData();
    } catch (err: any) {
      setError(err?.message || 'Erreur lors de la désactivation.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSavePolicy = async (nextPolicy: SecurityPolicy) => {
    setBusyAction('policy');
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await adminFetchWithStepUp('/api/admin/security/policy', {
        method: 'PUT',
        headers,
        body: JSON.stringify(nextPolicy),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erreur de mise à jour.');
      setPolicy(data.policy);
      showToast('Politique de sécurité enregistrée.');
      await loadSecurityData();
    } catch (err: any) {
      setError(err?.message || 'Impossible de enregistrer la politique.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setBusyAction(`revoke:${sessionId}`);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await adminFetchWithStepUp(`/api/admin/security/sessions/${sessionId}/revoke`, {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Erreur lors de la révocation.');
      showToast('Session révoquée immédiatement.');
      await loadSecurityData();
    } catch (err: any) {
      setError(err?.message || 'Impossible de révoquer cette session.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAcknowledgeEvent = async (eventId: string) => {
    setBusyAction(`ack:${eventId}`);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/security/events/${eventId}/acknowledge`, {
        method: 'POST',
        headers,
      });
      if (res.ok) {
        await loadSecurityData();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handlePingClamAv = async () => {
    setBusyAction('clamav-ping');
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/security/clamav/ping', {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Impossible de tester ClamAV.');
      setInfrastructure((prev) => (prev ? { ...prev, clamAv: data.clamAv } : prev));
      if (data.clamAv?.reachable) {
        showToast('Connecteur ClamAV opérationnel (PONG reçu).');
      } else {
        showToast(
          data.clamAv?.configured
            ? `ClamAV non joignable (${data.clamAv?.error || 'vérifiez le service'})`
            : 'ClamAV non activé — analyse de signatures et formats active.'
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Erreur lors du test ClamAV.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">
          ✅ {toast}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 flex flex-wrap items-center justify-between gap-2">
          <span>❌ {error}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadSecurityData()}
              className="px-3 py-1.5 text-xs font-semibold bg-white border border-rose-300 text-rose-800 rounded-lg hover:bg-rose-100 cursor-pointer"
            >
              Réessayer
            </button>
            {(error.toLowerCase().includes('authentification') ||
              error.toLowerCase().includes('jeton') ||
              error.toLowerCase().includes('session') ||
              error.toLowerCase().includes('reconnecter')) && (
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

      {/* Summary metrics for Primary Admin */}
      {isPrimaryAdmin && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              🚨 Alertes ouvertes
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900">
              {summary.openAlertsCount}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              dont {summary.criticalAlertsCount} critique(s)
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              💻 Sessions actives
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900">
              {summary.activeSessionsCount}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Appareils admin suivis
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              📱 Comptes avec 2FA
            </div>
            <div className="mt-2 text-2xl font-black text-indigo-700">
              {summary.enrolledAdminsCount}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              TOTP vérifié côté serveur
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              🛡️ Protection session
            </div>
            <div className="mt-2 text-sm font-extrabold text-slate-900">
              {selfStatus?.stepUpActive
                ? 'Réauthentification active'
                : selfStatus?.enrolled
                ? '2FA configurée'
                : 'Standard'}
            </div>
            <div className="text-xs text-slate-500 mt-1 truncate">
              {selfStatus?.currentDeviceLabel || 'Navigateur'}
            </div>
          </div>
        </div>
      )}

      {/* Personal 2FA TOTP Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <span>🔐</span>
              <span>Ma double authentification (2FA TOTP)</span>
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Protégez votre accès administrateur avec Google Authenticator, Authy, 1Password ou Apple Mots de passe.
            </p>
          </div>
          <div>
            {selfStatus?.enrolled ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
                ✅ 2FA Activée ({selfStatus.backupCodesRemaining} code(s) secours)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                ⚠️ 2FA Non configurée
              </span>
            )}
          </div>
        </div>

        {loading && !selfStatus ? (
          <div className="py-6 text-sm text-slate-500">⏳ Chargement de votre état de sécurité...</div>
        ) : (
          <>
            {backupCodes && backupCodes.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-amber-950">
                      🔑 Vos 8 codes de secours à usage unique
                    </h3>
                    <p className="text-xs text-amber-800 mt-0.5">
                      Conservez-les en lieu sûr. Ils ne seront affichés qu’une seule fois.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(backupCodes.join('\n'));
                      showToast('Codes de secours copiés dans le presse-papiers.');
                    }}
                    className="rounded-lg bg-amber-900 text-white text-xs font-bold px-3 py-2 cursor-pointer"
                  >
                    📋 Copier les codes
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {backupCodes.map((c) => (
                    <div
                      key={c}
                      className="rounded-lg bg-white border border-amber-200 px-3 py-2 text-center font-mono text-sm font-bold text-slate-900"
                    >
                      {c}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!selfStatus?.enrolled && !setupData && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div className="text-sm text-slate-700">
                  <div className="font-bold text-slate-900">
                    Recommandation de sécurité maximale
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Une fois activée, un code à 6 chiffres sera exigé pour les actions critiques (rôles, création de compte, sauvegardes, politique de sécurité).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction === 'setup'}
                  onClick={handleStartEnroll}
                  className="shrink-0 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-bold px-4 py-2.5 cursor-pointer"
                >
                  {busyAction === 'setup' ? '⏳ Préparation...' : '📱 Activer la 2FA (QR Code)'}
                </button>
              </div>
            )}

            {setupData && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <div className="flex flex-col items-center justify-center bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                  <img
                    src={setupData.qrDataUrl}
                    alt="QR Code 2FA Simplify"
                    className="w-44 h-44 rounded-lg border border-slate-100"
                  />
                  <div className="w-full text-center space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Clé manuelle
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <code className="rounded bg-slate-100 px-2.5 py-1 text-xs font-mono text-slate-900 break-all">
                        {setupData.secretBase32}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(setupData.secretBase32);
                          setCopiedSecret(true);
                          setTimeout(() => setCopiedSecret(false), 2000);
                        }}
                        className="text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
                      >
                        {copiedSecret ? '✅' : '📋'}
                      </button>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleConfirmEnroll} className="space-y-4">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Étape 2 : Confirmez avec votre application
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">
                      Scannez le QR Code puis entrez le code à 6 chiffres affiché dans votre application Authenticator.
                    </p>
                  </div>
                  <input
                    type="text"
                    required
                    value={enrollCode}
                    onChange={(e) => setEnrollCode(e.target.value)}
                    placeholder="123456"
                    maxLength={8}
                    inputMode="numeric"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-center text-lg font-mono tracking-widest text-slate-900"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={enrolling || enrollCode.trim().length < 6}
                      className="flex-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-bold px-4 py-2.5 cursor-pointer"
                    >
                      {enrolling ? '⏳ Validation...' : '✅ Activer la 2FA'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSetupData(null)}
                      className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold px-4 py-2.5 cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                </form>
              </div>
            )}

            {selfStatus?.enrolled && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <form
                  onSubmit={handleVerifySession}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      🛡️ Déverrouiller les actions sensibles
                    </span>
                    {selfStatus.stepUpActive && (
                      <span className="text-xs font-bold text-emerald-700">
                        Actif jusqu’à {formatFrDate(selfStatus.stepUpExpiresAt)}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value)}
                      placeholder="Code à 6 chiffres"
                      maxLength={8}
                      inputMode="numeric"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900"
                    />
                    <button
                      type="submit"
                      disabled={busyAction === 'verify' || verifyCode.trim().length < 6}
                      className="rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold px-3.5 py-2 cursor-pointer"
                    >
                      Vérifier
                    </button>
                  </div>
                </form>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    Dernière vérification 2FA :{' '}
                    <strong className="text-slate-900">
                      {formatFrDate(selfStatus.lastVerifiedAt)}
                    </strong>
                  </div>
                  {!showDisableForm ? (
                    <button
                      type="button"
                      onClick={() => setShowDisableForm(true)}
                      className="self-start rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold px-3 py-2 cursor-pointer"
                    >
                      🔓 Désactiver ma 2FA
                    </button>
                  ) : (
                    <form onSubmit={handleDisable2fa} className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        required
                        value={disableCode}
                        onChange={(e) => setDisableCode(e.target.value)}
                        placeholder="Code 2FA ou secours"
                        className="flex-1 min-w-[140px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono"
                      />
                      <button
                        type="submit"
                        disabled={busyAction === 'disable'}
                        className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3 py-1.5 cursor-pointer"
                      >
                        Confirmer
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowDisableForm(false);
                          setDisableCode('');
                        }}
                        className="rounded-lg border border-slate-200 bg-white text-slate-600 text-xs px-2.5 py-1.5 cursor-pointer"
                      >
                        Annuler
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Primary Admin Only: Global Policy, Sessions & Security Events */}
      {isPrimaryAdmin && policy && (
        <>
          {/* Global Admin Security Policy */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  🛡️ Politique de sécurité administrateur
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Appliquée côté serveur sur les routes administrateur et les opérations sensibles.
                </p>
              </div>
              <button
                type="button"
                disabled={busyAction === 'policy'}
                onClick={() => handleSavePolicy(policy)}
                className="rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold px-4 py-2 cursor-pointer"
              >
                {busyAction === 'policy' ? '⏳ Enregistrement...' : '💾 Enregistrer la politique'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.requireTwoFactorForPrimaryAdmins}
                  onChange={(e) =>
                    setPolicy({ ...policy, requireTwoFactorForPrimaryAdmins: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 rounded border-slate-300"
                />
                <div>
                  <div className="font-bold text-slate-900">
                    Exiger la 2FA pour les administrateurs principaux
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Bloque les actions critiques tant que la 2FA n’est pas activée.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.requireTwoFactorForCollaborators}
                  onChange={(e) =>
                    setPolicy({ ...policy, requireTwoFactorForCollaborators: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 rounded border-slate-300"
                />
                <div>
                  <div className="font-bold text-slate-900">
                    Exiger la 2FA pour les collaborateurs admin
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Renforce la protection des collaborateurs ayant des permissions sensibles.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.requireStepUpForSensitiveActions}
                  onChange={(e) =>
                    setPolicy({ ...policy, requireStepUpForSensitiveActions: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 rounded border-slate-300"
                />
                <div>
                  <div className="font-bold text-slate-900">
                    Réauthentification pour actions sensibles
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Exige une confirmation récente pour les rôles, créations de comptes et sauvegardes.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.alertOnNewDeviceOrIp}
                  onChange={(e) =>
                    setPolicy({ ...policy, alertOnNewDeviceOrIp: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 rounded border-slate-300"
                />
                <div>
                  <div className="font-bold text-slate-900">
                    Alertes connexions inhabituelles
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Journalise et envoie une alerte lors d’un nouvel appareil ou nouveau réseau.
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Infrastructure Hardening Status: PostgreSQL TLS, RLS & Antivirus */}
          {infrastructure && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    🧱 Infrastructure, Base de Données & Antivirus
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    État du chiffrement PostgreSQL, de l’isolation RLS par utilisateur et du scan des téléversements.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction === 'clamav-ping'}
                  onClick={() => void handlePingClamAv()}
                  className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold px-3.5 py-2 cursor-pointer"
                >
                  {busyAction === 'clamav-ping' ? '⏳ Test...' : '🔍 Tester ClamAV'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1">
                  <div className="font-extrabold text-slate-800">🔒 PostgreSQL TLS</div>
                  <div className="text-slate-600">
                    Cible : <strong className="text-slate-900">{infrastructure.postgresTls.targetScope}</strong> • Mode :{' '}
                    <strong className="text-slate-900">{infrastructure.postgresTls.mode}</strong>
                  </div>
                  <div className="text-slate-500">
                    Vérification certificat :{' '}
                    {infrastructure.postgresTls.rejectUnauthorized ? '✅ Stricte' : '⚠️ Assouplie'}
                    {infrastructure.postgresTls.hasCustomCa ? ' • CA personnalisée' : ''}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1">
                  <div className="font-extrabold text-slate-800">🧩 Isolation RLS PostgreSQL</div>
                  <div className="text-slate-600">
                    Tables protégées :{' '}
                    <strong className="text-emerald-700">
                      {infrastructure.postgresRls.protectedTablesCount} / {infrastructure.postgresRls.existingTablesCount}
                    </strong>
                  </div>
                  <div className="text-slate-500">
                    Mode strict FORCE : {infrastructure.postgresRls.forceModeEnabled ? '✅ Activé' : 'Progressif'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1">
                  <div className="font-extrabold text-slate-800">🦠 Scan Fichiers & ClamAV</div>
                  <div className="text-slate-600">
                    Moteur :{' '}
                    <strong className="text-slate-900">
                      {infrastructure.clamAv.configured
                        ? `ClamAV (${infrastructure.clamAv.target})`
                        : 'Magic-bytes + Anti-ZIP Bomb + Signatures'}
                    </strong>
                  </div>
                  <div className="text-slate-500">
                    {infrastructure.clamAv.configured
                      ? infrastructure.clamAv.reachable === true
                        ? '✅ Service joignable (PONG)'
                        : infrastructure.clamAv.reachable === false
                        ? `⚠️ Injoignable (${infrastructure.clamAv.error || 'hors ligne'})`
                        : infrastructure.clamAv.failClosed
                        ? 'Mode strict (fail-closed)'
                        : 'Mode tolérant (fail-open)'
                      : 'ClamAV externe optionnel non activé'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Admin Sessions & Devices */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  💻 Sessions & appareils administrateur
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Révoquez immédiatement toute session ou appareil inconnu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadSecurityData()}
                className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold px-3 py-1.5 cursor-pointer"
              >
                🔄 Actualiser
              </button>
            </div>

            {sessions.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500 text-center">
                Aucune session enregistrée pour le moment.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {sessions.map((s) => (
                  <div
                    key={s.sessionId}
                    className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      s.revoked ? 'bg-slate-50/70 opacity-65' : 'bg-white'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
                        <span>{s.deviceLabel}</span>
                        <span className="text-xs font-mono text-slate-500">({s.ipMasked})</span>
                        {s.isCurrent && (
                          <span className="rounded bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                            Session actuelle
                          </span>
                        )}
                        {s.twoFactorVerifiedAt && !s.revoked && (
                          <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                            🔐 2FA vérifiée
                          </span>
                        )}
                        {s.revoked && (
                          <span className="rounded bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                            🚫 Révoquée
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {s.email} • {s.actorType === 'primary_admin' ? 'Admin principal' : 'Collaborateur'} • Dernière activité : {formatFrDate(s.lastSeenAt)}
                      </div>
                    </div>
                    {!s.revoked && (
                      <button
                        type="button"
                        disabled={busyAction === `revoke:${s.sessionId}`}
                        onClick={() => void handleRevokeSession(s.sessionId)}
                        className="shrink-0 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold px-3 py-1.5 cursor-pointer"
                      >
                        🚫 Révoquer
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Security Events Journal */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  🚨 Journal des événements de sécurité
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Connexions inhabituelles, validations 2FA, refus d’accès et modifications critiques.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'critical', 'warning', 'info'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setSeverityFilter(lvl)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                      severityFilter === lvl
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lvl === 'all'
                      ? 'Tous'
                      : lvl === 'critical'
                      ? '🚨 Critiques'
                      : lvl === 'warning'
                      ? '⚠️ Alertes'
                      : 'ℹ️ Infos'}
                  </button>
                ))}
              </div>
            </div>

            {events.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                Aucun événement enregistré pour ce filtre.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {events.map((ev) => {
                  const badge =
                    ev.severity === 'critical'
                      ? { icon: '🚨', cls: 'bg-rose-50 text-rose-800 border-rose-200' }
                      : ev.severity === 'warning'
                      ? { icon: '⚠️', cls: 'bg-amber-50 text-amber-900 border-amber-200' }
                      : { icon: 'ℹ️', cls: 'bg-slate-100 text-slate-700 border-slate-200' };

                  return (
                    <div
                      key={ev.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-bold ${badge.cls}`}
                          >
                            {badge.icon} {ev.category}
                          </span>
                          <span className="text-xs text-slate-400">
                            {formatFrDate(ev.createdAt)}
                          </span>
                          {ev.acknowledged && (
                            <span className="text-[11px] font-semibold text-emerald-700">
                              ✅ Acquitté
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-semibold text-slate-900">
                          {ev.summary}
                        </div>
                        <div className="text-xs text-slate-500">
                          {ev.actorEmail || 'Système'}
                          {ev.deviceLabel ? ` • ${ev.deviceLabel}` : ''}
                          {ev.ipAddress ? ` • ${ev.ipAddress}` : ''}
                        </div>
                      </div>
                      {!ev.acknowledged && ev.severity !== 'info' && (
                        <button
                          type="button"
                          disabled={busyAction === `ack:${ev.id}`}
                          onClick={() => void handleAcknowledgeEvent(ev.id)}
                          className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold px-3 py-1.5 cursor-pointer"
                        >
                          ✅ Acquitter
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default AdminSecurityTab;
