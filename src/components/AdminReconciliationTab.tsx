import React, { useCallback, useEffect, useState } from 'react';
import { authService, requestSessionReauth } from '../lib/authService';

interface PendingOperationRow {
  id: string;
  idempotencyKey: string;
  userId: number;
  moduleCode: string;
  capabilityCode: string;
  providerCode: string | null;
  modelName: string | null;
  status: string;
  creditsEstimated: number;
  creditsDebited: number;
  creditsRefunded: number;
  walletSplit: {
    bonus: number;
    subscription: number;
    purchased: number;
  };
  errorCode: string | null;
  errorMessage: string | null;
  lockedAt: string | null;
  expiresAt: string;
}

function formatDateTimeFr(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function AdminReconciliationTab() {
  const [operations, setOperations] = useState<PendingOperationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [notesByOp, setNotesByOp] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const getHeaders = async () => {
    const token = (await authService.getFreshToken()) || authService.getToken();
    if (!token) {
      throw new Error("Authentification requise : jeton manquant. Veuillez vous reconnecter.");
    }
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  };

  const fetchPendingOperations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await getHeaders();
      const res = await fetch('/api/monetization/operations/reconciliation?limit=100', {
        cache: 'no-store',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Impossible de charger les opérations en attente.');
      }
      setOperations(Array.isArray(data.operations) ? data.operations : []);
    } catch (err: any) {
      setError(err?.message || 'Erreur réseau lors du chargement.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPendingOperations();
  }, [fetchPendingOperations]);

  const handleRunScan = async () => {
    setScanning(true);
    setFeedback(null);
    try {
      const headers = await getHeaders();
      const res = await fetch('/api/monetization/operations/reconcile', {
        method: 'POST',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Échec du scan de réconciliation.');
      }
      const marked = Number(data?.summary?.expiredLocksMarked || 0);
      const pending = Number(data?.summary?.pendingReconciliationCount || 0);
      setFeedback({
        type: 'success',
        text: `Scan terminé : ${marked} verrou(x) expiré(s) détecté(s) · ${pending} opération(s) en attente de décision.`,
      });
      await fetchPendingOperations();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Impossible d’exécuter le scan.' });
    } finally {
      setScanning(false);
    }
  };

  const handleResolveOperation = async (
    operationId: string,
    action: 'mark_reconciled' | 'refund_and_reconcile'
  ) => {
    setResolvingId(operationId);
    setFeedback(null);
    try {
      const headers = await getHeaders();
      const note = (notesByOp[operationId] || '').trim();
      const res = await fetch(`/api/monetization/operations/${encodeURIComponent(operationId)}/resolve`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ action, note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Impossible de résoudre cette opération.');
      }
      const refunded = Number(data.refunded || 0);
      setFeedback({
        type: 'success',
        text:
          action === 'refund_and_reconcile'
            ? `Opération ${operationId} réconciliée (${refunded > 0 ? `+${refunded} crédits remboursés dans les compartiments d’origine` : 'aucun débit à rembourser'}).`
            : `Opération ${operationId} clôturée sans remboursement.`,
      });
      setOperations((prev) => prev.filter((op) => op.id !== operationId));
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erreur lors de la résolution.' });
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            ⚖️ Supervision & Réconciliation des Opérations IA
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Inspectez les verrous expirés ou timeouts incertains avant toute décision de remboursement. Aucun crédit n’est remboursé à l’aveugle.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRunScan}
            disabled={scanning}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {scanning ? '⏳ Analyse en cours...' : '🔍 Scanner les verrous expirés'}
          </button>
          <button
            type="button"
            onClick={() => void fetchPendingOperations()}
            disabled={loading}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            🔄 Actualiser
          </button>
        </div>
      </div>

      {/* Feedback & Error */}
      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{feedback.type === 'success' ? '✅' : '⚠️'} {feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 flex flex-wrap items-center justify-between gap-2">
          <span>⚠️ {error}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchPendingOperations()}
              className="underline font-semibold cursor-pointer"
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
                className="px-3 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800 cursor-pointer"
              >
                🔑 Se reconnecter
              </button>
            )}
          </div>
        </div>
      )}

      {/* Operations Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            Opérations en attente de réconciliation
          </span>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {operations.length} élément{operations.length > 1 ? 's' : ''}
          </span>
        </div>

        {loading ? (
          <div className="p-8 space-y-3">
            <div className="h-10 bg-slate-100 rounded animate-pulse" />
            <div className="h-10 bg-slate-100 rounded animate-pulse" />
          </div>
        ) : operations.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              ✅ Aucune opération incertaine en attente
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Toutes les exécutions IA persistées sont confirmées ou déjà réconciliées. Lancez un scan manuel si vous souhaitez vérifier les verrous expirés.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-3 px-4">Opération / Capacité</th>
                  <th className="py-3 px-4">Utilisateur</th>
                  <th className="py-3 px-4">Fournisseur</th>
                  <th className="py-3 px-4 text-right">Débité</th>
                  <th className="py-3 px-4">Motif / Expiration</th>
                  <th className="py-3 px-4 text-right">Décision admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {operations.map((op) => {
                  const isBusy = resolvingId === op.id;
                  return (
                    <tr key={op.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3.5 px-4">
                        <p className="font-mono text-[11px] font-semibold text-slate-900">{op.id}</p>
                        <p className="text-slate-600 mt-0.5">{op.moduleCode} · {op.capabilityCode}</p>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                        #{op.userId}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">
                        {op.providerCode || '—'}
                        {op.modelName ? <span className="text-slate-400"> · {op.modelName}</span> : null}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <span className="font-bold text-slate-900">{op.creditsDebited} cr</span>
                        <span className="block text-[10px] text-slate-400">
                          est. {op.creditsEstimated} cr
                        </span>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="font-medium text-amber-800">{op.errorCode || 'TIMEOUT_UNCERTAIN'}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                          {op.errorMessage || 'Aucune confirmation finale reçue.'}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-1 tabular-nums">
                          Expiré le {formatDateTimeFr(op.expiresAt)}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-right space-y-2 min-w-[230px]">
                        <input
                          type="text"
                          value={notesByOp[op.id] || ''}
                          onChange={(e) =>
                            setNotesByOp((prev) => ({ ...prev, [op.id]: e.target.value }))
                          }
                          placeholder="Note d’audit (optionnelle)..."
                          disabled={isBusy}
                          className="w-full px-2.5 py-1.5 text-[11px] rounded-md border border-slate-200 focus:outline-none focus:border-slate-400"
                        />
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleResolveOperation(op.id, 'mark_reconciled')}
                            className="px-2.5 py-1.5 rounded-md text-[11px] font-semibold border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            {isBusy ? '⏳' : '✅'} Clôturer
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleResolveOperation(op.id, 'refund_and_reconcile')}
                            className="px-2.5 py-1.5 rounded-md text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            {isBusy ? '⏳' : '↩️'} Rembourser & Réconcilier
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
