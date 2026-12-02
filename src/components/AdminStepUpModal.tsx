import React, { useEffect, useState } from 'react';
import { authService } from '../lib/authService';
import {
  type AdminStepUpPromptRequest,
  resolveActiveAdminStepUp,
  setAdminStepUpToken,
  subscribeAdminStepUpPrompt,
  triggerNavigateToSecurityTab,
} from '../lib/adminStepUp';

const ACTION_LABELS: Record<string, string> = {
  admin_create_user: 'Création d’un compte utilisateur',
  change_user_role: 'Modification du rôle administrateur',
  update_engine_mode: 'Modification du moteur IA système',
  create_database_backup: 'Création d’une sauvegarde serveur',
  verify_database_restore: 'Vérification isolée d’une sauvegarde',
  invite_admin_collaborator: 'Ajout d’un collaborateur administratif',
  update_admin_collaborator: 'Modification des permissions collaborateur',
  reactivate_admin_collaborator: 'Réactivation d’un collaborateur administratif',
  revoke_admin_collaborator: 'Révocation d’un collaborateur administratif',
  update_security_policy: 'Mise à jour de la politique de sécurité',
  revoke_admin_session: 'Révocation d’une session administrateur',
};

export const AdminStepUpModal: React.FC = () => {
  const [prompt, setPrompt] = useState<AdminStepUpPromptRequest | null>(null);
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return subscribeAdminStepUpPrompt((nextPrompt) => {
      setPrompt(nextPrompt);
      setCode('');
      setUseRecovery(false);
      setError(null);
      setSubmitting(false);
    });
  }, []);

  if (!prompt) return null;

  const isEnrollmentRequired = prompt.code === 'ADMIN_2FA_ENROLLMENT_REQUIRED';
  const actionLabel = (prompt.action && ACTION_LABELS[prompt.action]) || 'Opération sensible';

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const token = (await authService.getFreshToken()) || authService.getToken();
      if (!token) {
        throw new Error('Session expirée. Veuillez vous reconnecter.');
      }

      const body = prompt.twoFactorEnrolled
        ? useRecovery
          ? { recoveryCode: code.trim() }
          : { code: code.trim() }
        : { confirmFreshAuth: true };

      const res = await fetch('/api/admin/security/2fa/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.stepUpToken) {
        throw new Error(data?.error || 'Validation de sécurité refusée.');
      }

      setAdminStepUpToken(data.stepUpToken, data.stepUpExpiresAt);
      resolveActiveAdminStepUp(true);
    } catch (err: any) {
      setError(err?.message || 'Erreur lors de la vérification.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-2xl leading-none">
              {isEnrollmentRequired ? '⚠️' : '🔐'}
            </span>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {isEnrollmentRequired
                  ? 'Activation 2FA requise'
                  : 'Réauthentification requise'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{actionLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => resolveActiveAdminStepUp(false)}
            className="text-slate-400 hover:text-slate-700 text-sm font-bold px-2 py-1 cursor-pointer"
            aria-label="Fermer"
          >
            ✖️
          </button>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">
          {prompt.message ||
            (prompt.twoFactorEnrolled
              ? 'Saisissez le code à 6 chiffres généré par votre application d’authentification pour confirmer cette action.'
              : 'Confirmez votre identité pour autoriser cette opération sensible pendant 15 minutes.')}
        </p>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
            ❌ {error}
          </div>
        )}

        {isEnrollmentRequired ? (
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                resolveActiveAdminStepUp(false);
                triggerNavigateToSecurityTab();
              }}
              className="flex-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold px-4 py-2.5 cursor-pointer"
            >
              🔐 Configurer ma 2FA maintenant
            </button>
            <button
              type="button"
              onClick={() => resolveActiveAdminStepUp(false)}
              className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-sm font-semibold px-4 py-2.5 cursor-pointer"
            >
              Annuler
            </button>
          </div>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-4">
            {prompt.twoFactorEnrolled && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    {useRecovery
                      ? 'Code de secours (8 caractères)'
                      : 'Code d’authentification (6 chiffres)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setUseRecovery((prev) => !prev);
                      setCode('');
                      setError(null);
                    }}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                  >
                    {useRecovery ? 'Utiliser l’app 2FA' : 'Utiliser un code de secours'}
                  </button>
                </div>
                <input
                  type="text"
                  autoFocus
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={useRecovery ? 'ABCD-EFGH' : '123456'}
                  maxLength={useRecovery ? 12 : 8}
                  inputMode={useRecovery ? 'text' : 'numeric'}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center text-lg font-mono tracking-widest text-slate-900 focus:border-indigo-500 focus:outline-hidden"
                />
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="submit"
                disabled={submitting || (prompt.twoFactorEnrolled && !code.trim())}
                className="flex-1 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-bold px-4 py-2.5 cursor-pointer"
              >
                {submitting ? '⏳ Vérification...' : '🛡️ Confirmer et continuer'}
              </button>
              <button
                type="button"
                onClick={() => resolveActiveAdminStepUp(false)}
                className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-sm font-semibold px-4 py-2.5 cursor-pointer"
              >
                Annuler
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default AdminStepUpModal;
