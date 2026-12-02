import { showErrorToast } from '../components/ErrorToast';
import i18next from 'i18next';

export function handleMonetizationError(error: any) {
  let message = i18next.t('errors.unknown', 'Une erreur est survenue.');
  
  if (error && typeof error === 'object') {
    if (error.code === 'QUOTA_EXCEEDED') {
       const hasQuota = typeof error.used === 'number' && typeof error.limit === 'number';
       const limitText = hasQuota ? `\nVous avez utilisé ${error.used}/${error.limit}.\nPassez à un forfait supérieur pour continuer.` : '';

       if (error.operation?.startsWith('share')) {
         message = i18next.t('errors.sharingLimit', "Vous avez atteint votre limite de partage.") + limitText;
       } else if (error.operation?.startsWith('download') || error.operation?.startsWith('export')) {
         message = i18next.t('errors.downloadLimit', "Vous avez atteint votre limite de téléchargement.");
       } else {
         message = i18next.t('errors.quotaExceeded', "Vous avez atteint votre limite de documents.") + limitText;
       }
    } else if (error.code === 'STORAGE_LIMIT_EXCEEDED') {
       message = i18next.t('errors.storageLimit', "Vous avez atteint votre limite d'espace de stockage. Libérez de l'espace ou passez à un forfait supérieur.");
    } else if (error.code === 'INSUFFICIENT_API_CREDITS') {
       message = i18next.t('errors.insufficientCredits', "Crédits IA insuffisants.");
    } else if (error.error && typeof error.error === 'string') {
      message = error.error;
    } else if (error.message && typeof error.message === 'string') {
      message = error.message;
    }
  } else if (typeof error === 'string') {
    message = error;
  }

  // Filter out any raw database/SQL traces or internal stack dumps
  if (/Failed query|pg_advisory|SELECT |INSERT |UPDATE |syntax error|relation "|column "|transaction is aborted/i.test(message)) {
    message = "Une opération n'a pas pu être synchronisée avec le serveur. Vos modifications sont conservées localement.";
  }
  
  showErrorToast(message);

  if (error && (error.upgradeRequired || error.code === 'QUOTA_EXCEEDED' || error.code === 'SUBSCRIPTION_REQUIRED' || error.code === 'STORAGE_LIMIT_EXCEEDED' || error.code === 'INSUFFICIENT_API_CREDITS')) {
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('upgradeRequested'));
    }, 800);
  }
}
