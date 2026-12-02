import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { authService } from '../lib/authService';

export interface CreditWalletData {
  userId: number;
  bonusBalance: number;
  subscriptionBalance: number;
  purchasedBalance: number;
  totalBalance: number;
  subscriptionExpiresAt: string | null;
  welcomeBonusClaimedAt: string | null;
  totalGranted: number;
  totalConsumed: number;
  totalRefunded: number;
}

export interface WalletLedgerEntry {
  id: number;
  bucket: 'bonus' | 'subscription' | 'purchased';
  entryType: string;
  amountDelta: number;
  balanceAfterBucket: number;
  totalBalanceAfter: number;
  capabilityCode: string | null;
  operationId: string | null;
  referenceId: string | null;
  providerCode: string | null;
  metadata?: Record<string, any>;
  createdAt: string | null;
}

interface UserWalletSectionProps {
  onOpenPaygPacks?: () => void;
  onWalletUpdated?: (wallet: CreditWalletData) => void;
  compact?: boolean;
}

const BUCKET_META: Record<'bonus' | 'subscription' | 'purchased', { emoji: string; label: string; hint: string }> = {
  bonus: {
    emoji: '🎁',
    label: 'Bonus',
    hint: 'Consommé en 1er',
  },
  subscription: {
    emoji: '📅',
    label: 'Abonnement',
    hint: 'Consommé en 2e · cycle mensuel',
  },
  purchased: {
    emoji: '🪙',
    label: 'Achetés (PAYG)',
    hint: 'Consommé en dernier · sans expiration',
  },
};

const ENTRY_TYPE_LABELS: Record<string, string> = {
  grant: 'Attribution',
  debit: 'Utilisation IA',
  refund: 'Remboursement',
  expire: 'Expiration cycle',
  legacy_sync: 'Synchronisation',
  adjustment: 'Ajustement',
};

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

function formatDateFr(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const UserWalletSection: React.FC<UserWalletSectionProps> = ({
  onOpenPaygPacks,
  onWalletUpdated,
  compact = false,
}) => {
  const [wallet, setWallet] = useState<CreditWalletData | null>(null);
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bucketFilter, setBucketFilter] = useState<'all' | 'bonus' | 'subscription' | 'purchased'>('all');
  const [claimingBonus, setClaimingBonus] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadWallet = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await authService.getFreshToken();
      if (!token || token === 'guest-local-session' || token.startsWith('guest-')) {
        setError('Connectez-vous pour consulter votre portefeuille de crédits.');
        setLoading(false);
        return;
      }

      const res = await fetch('/api/monetization/me', {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Impossible de charger le portefeuille de crédits.');
      }

      setWallet(data.wallet || null);
      setLedger(Array.isArray(data.recentLedger) ? data.recentLedger : []);
      if (data.wallet && onWalletUpdated) {
        onWalletUpdated(data.wallet);
      }
    } catch (err: any) {
      setError(err?.message || 'Erreur lors du chargement du portefeuille.');
    } finally {
      setLoading(false);
    }
  }, [onWalletUpdated]);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const handleClaimWelcomeBonus = async () => {
    setFeedback(null);
    setClaimingBonus(true);
    try {
      const token = await authService.getFreshToken();
      if (!token || token === 'guest-local-session') {
        setFeedback({ type: 'error', text: 'Veuillez vous connecter pour réclamer le bonus.' });
        return;
      }
      const res = await fetch('/api/monetization/welcome-bonus/claim', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Impossible de réclamer le bonus de bienvenue.');
      }

      if (data.alreadyClaimed) {
        setFeedback({ type: 'success', text: 'Votre bonus de bienvenue de 25 crédits a déjà été attribué.' });
      } else {
        setFeedback({ type: 'success', text: `+${data.granted} crédits ajoutés dans votre compartiment Bonus.` });
      }
      await loadWallet();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erreur lors de la réclamation du bonus.' });
    } finally {
      setClaimingBonus(false);
    }
  };

  const filteredLedger = useMemo(() => {
    if (bucketFilter === 'all') return ledger;
    return ledger.filter((entry) => entry.bucket === bucketFilter);
  }, [ledger, bucketFilter]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
        <div className="h-5 w-48 bg-slate-100 dark:bg-slate-700 rounded animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="h-20 bg-slate-100 dark:bg-slate-700 rounded-lg animate-pulse" />
          <div className="h-20 bg-slate-100 dark:bg-slate-700 rounded-lg animate-pulse" />
          <div className="h-20 bg-slate-100 dark:bg-slate-700 rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-sm text-rose-700 dark:text-rose-300 font-medium">⚠️ {error}</p>
        <button
          type="button"
          onClick={() => void loadWallet()}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          🔄 Réessayer
        </button>
      </div>
    );
  }

  if (!wallet) return null;

  return (
    <div className="space-y-5">
      {/* Header + Total Balance + Actions */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 dark:border-slate-700 pb-4">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              💼 Portefeuille de crédits multi-compartiments
            </p>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                {wallet.totalBalance.toLocaleString('fr-FR')}
              </span>
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                crédits disponibles au total
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Ordre automatique : Bonus → Abonnement → Achetés (vos packs PAYG sont préservés en priorité).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!wallet.welcomeBonusClaimedAt && (
              <button
                type="button"
                onClick={handleClaimWelcomeBonus}
                disabled={claimingBonus}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {claimingBonus ? '⏳ Attribution...' : '🎁 Réclamer +25 crédits offerts'}
              </button>
            )}
            {onOpenPaygPacks && (
              <button
                type="button"
                onClick={onOpenPaygPacks}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                🪙 Acheter un pack PAYG
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadWallet()}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              🔄 Actualiser
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`rounded-lg px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2 border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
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

        {/* 3 Distinct Compartments */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Bonus */}
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {BUCKET_META.bonus.emoji} {BUCKET_META.bonus.label}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Priorité 1</span>
            </div>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2 tabular-nums">
              {wallet.bonusBalance.toLocaleString('fr-FR')}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {wallet.welcomeBonusClaimedAt
                ? `Bonus initial reçu le ${formatDateFr(wallet.welcomeBonusClaimedAt)}`
                : 'Bonus de bienvenue (25 cr) disponible'}
            </p>
          </div>

          {/* Subscription */}
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {BUCKET_META.subscription.emoji} {BUCKET_META.subscription.label}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Priorité 2</span>
            </div>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2 tabular-nums">
              {wallet.subscriptionBalance.toLocaleString('fr-FR')}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {wallet.subscriptionExpiresAt
                ? `Valables jusqu’au ${formatDateFr(wallet.subscriptionExpiresAt)}`
                : 'Inclus avec Essentiel, Pro ou Business'}
            </p>
          </div>

          {/* Purchased (PAYG) */}
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {BUCKET_META.purchased.emoji} {BUCKET_META.purchased.label}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Priorité 3</span>
            </div>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2 tabular-nums">
              {wallet.purchasedBalance.toLocaleString('fr-FR')}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Indépendants de l’abonnement · sans expiration
            </p>
          </div>
        </div>

        {/* Summary totals row */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-1">
          <span className="tabular-nums">Total attribué : <strong className="text-slate-700 dark:text-slate-200">+{wallet.totalGranted.toLocaleString('fr-FR')}</strong></span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">Consommé : <strong className="text-slate-700 dark:text-slate-200">-{wallet.totalConsumed.toLocaleString('fr-FR')}</strong></span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">Remboursé : <strong className="text-emerald-700 dark:text-emerald-400">+{wallet.totalRefunded.toLocaleString('fr-FR')}</strong></span>
        </div>
      </div>

      {/* Unified Ledger (hidden in compact overview mode) */}
      {!compact && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                🧾 Grand livre unifié des crédits
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Historique complet par compartiment ({filteredLedger.length} mouvement{filteredLedger.length > 1 ? 's' : ''})
              </p>
            </div>

            {/* Interactive Segmented Filter */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900/60 rounded-lg overflow-x-auto">
              {(['all', 'bonus', 'subscription', 'purchased'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setBucketFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    bucketFilter === key
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {key === 'all' ? 'Tous' : `${BUCKET_META[key].emoji} ${BUCKET_META[key].label}`}
                </button>
              ))}
            </div>
          </div>

          {filteredLedger.length === 0 ? (
            <div className="py-10 text-center space-y-2 border-t border-slate-100 dark:border-slate-700">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Aucun mouvement enregistré dans ce compartiment pour le moment.
              </p>
              {onOpenPaygPacks && (
                <button
                  type="button"
                  onClick={onOpenPaygPacks}
                  className="mt-2 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  🪙 Découvrir les packs de crédits
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-semibold">
                    <th className="py-2.5 pr-3">Date</th>
                    <th className="py-2.5 pr-3">Compartiment</th>
                    <th className="py-2.5 pr-3">Opération</th>
                    <th className="py-2.5 pr-3 text-right">Variation</th>
                    <th className="py-2.5 text-right">Solde total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                  {filteredLedger.map((entry) => {
                    const isPositive = entry.amountDelta >= 0;
                    const bucketInfo = BUCKET_META[entry.bucket] || BUCKET_META.purchased;
                    const typeLabel = ENTRY_TYPE_LABELS[entry.entryType] || entry.entryType;
                    const detailLabel = entry.capabilityCode || entry.metadata?.packName || entry.metadata?.planName || entry.metadata?.note || typeLabel;
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
                        <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {formatDateTimeFr(entry.createdAt)}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {bucketInfo.emoji} {bucketInfo.label}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-800 dark:text-slate-200">
                          <span className="font-medium">{typeLabel}</span>
                          {detailLabel !== typeLabel && (
                            <span className="text-slate-500 dark:text-slate-400"> · {String(detailLabel)}</span>
                          )}
                        </td>
                        <td
                          className={`py-2.5 pr-3 text-right font-bold tabular-nums whitespace-nowrap ${
                            isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {isPositive ? `+${entry.amountDelta.toLocaleString('fr-FR')}` : entry.amountDelta.toLocaleString('fr-FR')}
                        </td>
                        <td className="py-2.5 text-right font-semibold text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                          {entry.totalBalanceAfter.toLocaleString('fr-FR')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
