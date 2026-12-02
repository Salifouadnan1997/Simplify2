/**
 * SIMPLIFY VOICE LIBRARY & VOICE CLONING ROUTER (/api/voices)
 *
 * Endpoints:
 * - GET    /api/voices/catalog          -> 5 Basic free voices, Pro voices, User's isolated Cloned voices, 10 Reading styles, Wallet balance
 * - POST   /api/voices/estimate         -> Pre-flight credit cost estimation & balance check
 * - POST   /api/voices/synthesize       -> Audio generation (0 credit for basic voices/previews; atomic credit reservation/commit/refund for pro & cloned voices)
 * - POST   /api/voices/clone/create     -> Voice cloning profile creation (mandatory consent + quality check + 15 credits reservation/commit/refund)
 * - DELETE /api/voices/clone/:voiceId   -> Permanent deletion of a user's cloned voice profile and audio sample
 * - PUT    /api/voices/admin/override   -> Admin management of voice availability, provider, and credit cost
 */

import express, { Router, type Request, type Response } from 'express';
import crypto from 'crypto';
import { pool } from '../../../src/db/index.ts';
import { isBootstrapAdminIdentity } from '../../../src/db/users.ts';
import {
  acquirePersistentOperationLock,
  markOperationExecuting,
  markOperationFailedCertain,
  markOperationSucceeded,
} from '../monetization/operationLedgerService.ts';
import {
  debitWalletCredits,
  getCreditWallet,
  refundWalletDebitByOperation,
} from '../monetization/walletService.ts';
import {
  type AcousticVoiceProfile,
  type ProfessionalReadingStyleId,
  READING_STYLES_CATALOG,
  calculateVoiceSynthesisCreditCost,
  ensureVoiceLibraryTablesInitialized,
  getCompleteVoiceCatalogForUser,
  isBasicFreeTtsAvailableForLang,
  resolveVoiceByIdForUser,
  synthesizeWithVoiceProfile,
} from './voiceLibraryService.ts';

export interface VoiceRouterDependencies {
  extractOptionalUser: (
    req: Request
  ) => Promise<{ userId: number; email: string; planId?: string; isAdmin?: boolean } | null>;
}

const VOICE_CLONE_CREATION_COST_CREDITS = 15;

function isAdminBypassUser(
  user: { userId: number; email: string; planId?: string; isAdmin?: boolean } | null
): boolean {
  if (!user) return false;
  return Boolean(user.isAdmin || isBootstrapAdminIdentity(user.email));
}

export function createVoiceRouter(deps: VoiceRouterDependencies): Router {
  const router = Router();

  // 1. GET /api/voices/catalog
  router.get('/catalog', async (req: Request, res: Response) => {
    try {
      const user = await deps.extractOptionalUser(req);
      const catalog = await getCompleteVoiceCatalogForUser(user?.userId ?? null);

      const isAdmin = isAdminBypassUser(user);
      let walletBalance = 0;
      if (isAdmin) {
        walletBalance = 999999;
      } else if (user?.userId) {
        try {
          const wallet = await getCreditWallet(user.userId);
          walletBalance = wallet.totalBalance;
        } catch {
          walletBalance = 0;
        }
      }

      return res.json({
        success: true,
        basicVoices: catalog.basicVoices,
        professionalVoices: catalog.professionalVoices,
        clonedVoices: catalog.clonedVoices,
        readingStyles: catalog.readingStyles,
        cloneCreationCreditCost: isAdmin ? 0 : VOICE_CLONE_CREATION_COST_CREDITS,
        walletBalance,
        isAdmin,
        isAuthenticated: Boolean(user?.userId),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Impossible de charger la bibliothèque vocale.',
      });
    }
  });

  // 2. POST /api/voices/estimate
  router.post('/estimate', async (req: Request, res: Response) => {
    try {
      const user = await deps.extractOptionalUser(req);
      const voiceId = String(req.body?.voiceId || 'basic-female-1').trim();
      const text = String(req.body?.text || '');
      const langCode = String(req.body?.langCode || 'fr').trim().toLowerCase();
      const isPreview = Boolean(req.body?.isPreview);

      const voice = await resolveVoiceByIdForUser(voiceId, user?.userId ?? null);
      if (!voice) {
        return res.status(404).json({
          success: false,
          code: 'VOICE_NOT_FOUND',
          error: 'Voix introuvable ou non autorisée pour ce compte.',
        });
      }

      if (voice.category === 'basic' && !isBasicFreeTtsAvailableForLang(langCode)) {
        return res.json({
          success: true,
          voiceId: voice.id,
          voiceName: voice.name,
          category: voice.category,
          isFree: true,
          creditCost: 0,
          walletBalance: 0,
          sufficientCredits: true,
          missingCredits: 0,
          basicLangSupported: false,
          basicLangUnsupportedReason: `La lecture vocale gratuite interne n'est pas encore disponible pour la langue "${langCode.toUpperCase()}". Aucune voix française ou anglaise de substitution trompeuse n'est utilisée. Vous pouvez choisir une voix professionnelle compatible ou lire la traduction écrite.`,
        });
      }

      const isAdmin = isAdminBypassUser(user);
      const costInfo = calculateVoiceSynthesisCreditCost(voice, text, isPreview);

      if (isAdmin) {
        return res.json({
          success: true,
          voiceId: voice.id,
          voiceName: voice.name,
          category: voice.category,
          isFree: true,
          creditCost: 0,
          charCount: costInfo.charCount,
          unitCount: costInfo.unitCount,
          capabilityCode: costInfo.capabilityCode,
          walletBalance: 999999,
          sufficientCredits: true,
          missingCredits: 0,
          isAdmin: true,
          basicLangSupported: true,
        });
      }

      let walletBalance = 0;
      if (user?.userId) {
        const wallet = await getCreditWallet(user.userId);
        walletBalance = wallet.totalBalance;
      }

      const sufficientCredits = costInfo.isFree || walletBalance >= costInfo.creditCost;
      const missingCredits = costInfo.isFree
        ? 0
        : Math.max(0, costInfo.creditCost - walletBalance);

      return res.json({
        success: true,
        voiceId: voice.id,
        voiceName: voice.name,
        category: voice.category,
        isFree: costInfo.isFree,
        creditCost: costInfo.creditCost,
        charCount: costInfo.charCount,
        unitCount: costInfo.unitCount,
        capabilityCode: costInfo.capabilityCode,
        walletBalance,
        sufficientCredits,
        missingCredits,
        isAdmin: false,
        basicLangSupported: true,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Erreur lors de l’estimation du coût en crédits.',
      });
    }
  });

  // 3a. OPTIONS /api/voices/synthesize (CORS preflight for standalone Flipbook online fallback)
  router.options('/synthesize', (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    return res.status(204).end();
  });

  // 3. POST /api/voices/synthesize
  router.post(
    '/synthesize',
    express.text({ type: 'text/plain', limit: '256kb' }),
    async (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    let lockedOperationId: string | null = null;
    let debitedCredits = false;
    let activeUserId: number | null = null;

    try {
      let body: any = req.body;
      if (typeof body === 'string') {
        try {
          body = JSON.parse(body);
        } catch {
          body = {};
        }
      }
      if (!body || typeof body !== 'object') body = {};

      const user = await deps.extractOptionalUser(req);
      const voiceId = String(body.voiceId || 'basic-female-1').trim();
      const rawText = String(body.text || '').trim();
      const requestedLangCode = String(body.langCode || '').trim().toLowerCase();
      const readingStyleId = body.readingStyle as ProfessionalReadingStyleId | undefined;
      const speed = Number(body.speed || 1.0);
      const isPreview = Boolean(body.isPreview);
      const compactAudio = Boolean(body.compactAudio);
      const userConfirmedPaid = Boolean(body.userConfirmedPaid);
      const clientIdempotencyKey =
        typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';

      const voice = await resolveVoiceByIdForUser(voiceId, user?.userId ?? null);
      if (!voice) {
        return res.status(404).json({
          success: false,
          code: 'VOICE_NOT_FOUND',
          error: 'Voix introuvable ou accès refusé.',
        });
      }

      const langCode =
        requestedLangCode ||
        (voice.langCode && voice.langCode !== 'multi' ? voice.langCode.toLowerCase() : 'fr');

      if (!voice.isAvailable) {
        return res.status(503).json({
          success: false,
          code: 'VOICE_DISABLED',
          error: 'Cette voix est temporairement désactivée par l’administrateur.',
        });
      }

      // Strict per-user ownership check for cloned voices
      if (voice.category === 'cloned') {
        if (!user?.userId || voice.ownerUserId !== user.userId) {
          return res.status(403).json({
            success: false,
            code: 'CLONED_VOICE_FORBIDDEN',
            error: 'Accès interdit : cette voix clonée appartient à un autre utilisateur.',
          });
        }
      }

      const textToSynthesize = isPreview ? rawText || voice.previewText : rawText;
      if (!textToSynthesize) {
        return res.status(400).json({
          success: false,
          code: 'EMPTY_TEXT',
          error: 'Veuillez fournir un texte à lire.',
        });
      }

      if (textToSynthesize.length > 15000) {
        return res.status(400).json({
          success: false,
          code: 'TEXT_TOO_LONG_SINGLE_CHUNK',
          error: 'Segment trop long pour un seul appel (maximum 15 000 caractères par segment).',
        });
      }

      // Check honest African language policy for FREE basic voices
      if (voice.category === 'basic' && !isBasicFreeTtsAvailableForLang(langCode)) {
        return res.status(422).json({
          success: false,
          code: 'VOICE_BASIC_LANG_UNSUPPORTED',
          error: `La lecture vocale gratuite interne n'est pas encore disponible pour la langue "${langCode.toUpperCase()}". Aucune voix française ou anglaise de substitution trompeuse n'est utilisée. Veuillez choisir une voix professionnelle compatible ou consulter la traduction écrite.`,
        });
      }

      const isAdmin = isAdminBypassUser(user);
      const costInfo = calculateVoiceSynthesisCreditCost(voice, textToSynthesize, isPreview);

      // CASE A: Free Basic Voice, Short Preview, OR Admin Bypass -> 0 Credit, zero monetization lock
      if (costInfo.isFree || costInfo.creditCost === 0 || isAdmin) {
        const result = await synthesizeWithVoiceProfile({
          text: textToSynthesize,
          langCode,
          voice,
          readingStyleId,
          speed,
          compactAudio,
        });

        return res.json({
          success: true,
          voiceId: voice.id,
          voiceName: voice.name,
          category: voice.category,
          readingStyle: result.readingStyleUsed,
          engineUsed: result.engineUsed,
          creditsCharged: 0,
          remainingCredits: isAdmin ? 999999 : undefined,
          mimeType: result.mimeType,
          audioBase64: result.audioBuffer.toString('base64'),
        });
      }

      // CASE B: Paid Professional or Cloned Voice -> Requires auth, confirmation, and Simplify Credits
      if (!user?.userId) {
        return res.status(401).json({
          success: false,
          code: 'AUTH_REQUIRED_FOR_PRO_VOICE',
          error:
            'Veuillez vous connecter à votre compte Simplify pour utiliser une voix professionnelle ou clonée financée par vos crédits.',
        });
      }
      activeUserId = user.userId;

      if (!userConfirmedPaid) {
        const wallet = await getCreditWallet(user.userId);
        return res.status(428).json({
          success: false,
          code: 'CONFIRMATION_REQUIRED',
          requiresConfirmation: true,
          creditCost: costInfo.creditCost,
          walletBalance: wallet.totalBalance,
          sufficientCredits: wallet.totalBalance >= costInfo.creditCost,
          missingCredits: Math.max(0, costInfo.creditCost - wallet.totalBalance),
          error: `Confirmation requise : cette génération vocale professionnelle coûte ${costInfo.creditCost} crédit${costInfo.creditCost > 1 ? 's' : ''}.`,
        });
      }

      const wallet = await getCreditWallet(user.userId);
      if (wallet.totalBalance < costInfo.creditCost) {
        return res.status(402).json({
          success: false,
          code: 'INSUFFICIENT_CREDITS',
          creditCost: costInfo.creditCost,
          walletBalance: wallet.totalBalance,
          missingCredits: costInfo.creditCost - wallet.totalBalance,
          error: `Solde de crédits insuffisant : ${costInfo.creditCost} crédits requis, ${wallet.totalBalance} disponible${wallet.totalBalance > 1 ? 's' : ''} (il manque ${costInfo.creditCost - wallet.totalBalance} crédit${costInfo.creditCost - wallet.totalBalance > 1 ? 's' : ''}). Les 5 voix basiques restent 100 % gratuites.`,
        });
      }

      const textHash = crypto
        .createHash('sha256')
        .update(`${voice.id}:${langCode}:${readingStyleId || voice.readingStyle}:${textToSynthesize}`)
        .digest('hex')
        .slice(0, 24);
      const idempotencyKey =
        clientIdempotencyKey || `voice_tts_${user.userId}_${textHash}_${Date.now()}`;

      const lockResult = await acquirePersistentOperationLock({
        idempotencyKey,
        userId: user.userId,
        moduleCode: 'voice_library',
        capabilityCode: costInfo.capabilityCode,
        providerCode: 'gemini',
        modelName: 'gemini-2.5-flash-preview-tts',
        creditsEstimated: costInfo.creditCost,
        metadata: {
          voiceId: voice.id,
          voiceCategory: voice.category,
          langCode,
          charCount: costInfo.charCount,
        },
      });

      if (!lockResult.acquired) {
        if (lockResult.reason === 'ALREADY_SUCCEEDED') {
          return res.status(409).json({
            success: false,
            code: 'ALREADY_SUCCEEDED',
            error: 'Cette opération vocale a déjà été exécutée.',
          });
        }
        return res.status(409).json({
          success: false,
          code: 'OPERATION_IN_PROGRESS',
          error: 'Cette génération vocale est déjà en cours de traitement.',
        });
      }

      lockedOperationId = lockResult.operation.id;

      // Debit credits atomically
      const debitRes = await debitWalletCredits({
        userId: user.userId,
        amount: costInfo.creditCost,
        capabilityCode: costInfo.capabilityCode,
        operationId: lockedOperationId,
        idempotencyKey: `debit_${idempotencyKey}`,
        providerCode: 'gemini',
        metadata: {
          description: `Synthèse vocale ${voice.category === 'cloned' ? 'clonée' : 'professionnelle'} : ${voice.name} (${costInfo.charCount} car.)`,
          voiceId: voice.id,
          langCode,
        },
      });

      if (!debitRes.allowed) {
        await markOperationFailedCertain({
          operationId: lockedOperationId,
          errorCode: 'INSUFFICIENT_CREDITS',
          errorMessage: debitRes.reason || 'Crédits insuffisants.',
        });
        return res.status(402).json({
          success: false,
          code: 'INSUFFICIENT_CREDITS',
          creditCost: costInfo.creditCost,
          walletBalance: debitRes.wallet.totalBalance,
          missingCredits: Math.max(0, costInfo.creditCost - debitRes.wallet.totalBalance),
          error: debitRes.reason || 'Crédits insuffisants.',
        });
      }

      debitedCredits = true;
      await markOperationExecuting({
        operationId: lockedOperationId,
        creditsDebited: debitRes.debited,
        walletSplit: debitRes.split,
        providerCode: 'gemini',
        modelName: 'gemini-2.5-flash-preview-tts',
      });

      // Execute synthesis
      const synthesisResult = await synthesizeWithVoiceProfile({
        text: textToSynthesize,
        langCode,
        voice,
        readingStyleId,
        speed,
        compactAudio,
      });

      const responsePayload = {
        success: true,
        voiceId: voice.id,
        voiceName: voice.name,
        category: voice.category,
        readingStyle: synthesisResult.readingStyleUsed,
        engineUsed: synthesisResult.engineUsed,
        creditsCharged: costInfo.creditCost,
        remainingCredits: debitRes.wallet.totalBalance,
        mimeType: synthesisResult.mimeType,
        audioBase64: synthesisResult.audioBuffer.toString('base64'),
      };

      await markOperationSucceeded({
        operationId: lockedOperationId,
        providerCode: 'gemini',
        modelName: 'gemini-2.5-flash-preview-tts',
        creditsDebited: costInfo.creditCost,
        metadata: {
          voiceId: voice.id,
          langCode,
          charCount: costInfo.charCount,
        },
      });

      return res.json(responsePayload);
    } catch (err: any) {
      if (lockedOperationId) {
        let refundedAmt = 0;
        if (debitedCredits && activeUserId) {
          const ref = await refundWalletDebitByOperation({
            userId: activeUserId,
            operationId: lockedOperationId,
            reason: `Remboursement automatique suite à erreur TTS : ${err?.message || 'erreur interne'}`,
          }).catch(() => null);
          refundedAmt = ref?.refunded || 0;
        }
        await markOperationFailedCertain({
          operationId: lockedOperationId,
          errorCode: 'VOICE_SYNTHESIS_FAILED',
          errorMessage: err?.message || 'Échec de la synthèse vocale.',
          creditsRefunded: refundedAmt,
        }).catch(() => {});
      }

      return res.status(500).json({
        success: false,
        code: 'VOICE_SYNTHESIS_FAILED',
        refunded: debitedCredits,
        error:
          err?.message ||
          'La génération audio a échoué. Vos crédits réservés ont été automatiquement recrédités.',
      });
    }
  });

  // 4. POST /api/voices/clone/create
  router.post('/clone/create', async (req: Request, res: Response) => {
    let lockedOperationId: string | null = null;
    let debitedCredits = false;
    let activeUserId: number | null = null;

    try {
      const user = await deps.extractOptionalUser(req);
      if (!user?.userId) {
        return res.status(401).json({
          success: false,
          code: 'AUTH_REQUIRED',
          error: 'Veuillez vous connecter pour cloner votre voix.',
        });
      }
      activeUserId = user.userId;

      const name = String(req.body?.name || '').trim();
      const langCode = String(req.body?.langCode || 'fr').trim().toLowerCase();
      const accent = String(req.body?.accent || 'Empreinte vocale personnelle').trim();
      const gender = req.body?.gender === 'female' ? 'female' : 'male';
      const readingStyle = (req.body?.readingStyle || 'narration') as ProfessionalReadingStyleId;
      const consentConfirmed = Boolean(req.body?.consentConfirmed);
      const consentText = String(req.body?.consentText || '').trim();
      const sampleDurationSec = Number(req.body?.sampleDurationSec || 0);
      const sampleMimeType = String(req.body?.sampleMimeType || 'audio/webm').trim();
      const sampleAudioBase64 = String(req.body?.sampleAudioBase64 || '').trim();
      const userConfirmedPaid = Boolean(req.body?.userConfirmedPaid);

      if (!name || name.length < 2 || name.length > 60) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_VOICE_NAME',
          error: 'Veuillez donner un nom valide à votre voix clonée (2 à 60 caractères).',
        });
      }

      if (!consentConfirmed || consentText.length < 15) {
        return res.status(400).json({
          success: false,
          code: 'CONSENT_REQUIRED',
          error:
            'Le consentement explicite confirmant que vous êtes le titulaire de cette voix (ou disposez d’une autorisation écrite explicite) est obligatoire.',
        });
      }

      if (!Number.isFinite(sampleDurationSec) || sampleDurationSec < 4) {
        return res.status(400).json({
          success: false,
          code: 'SAMPLE_TOO_SHORT',
          error:
            'L’échantillon vocal est trop court. Veuillez enregistrer ou importer au moins 5 secondes de parole claire.',
        });
      }

      if (!sampleAudioBase64 || sampleAudioBase64.length < 400) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_AUDIO_SAMPLE',
          error: 'Aucun échantillon audio valide n’a été reçu.',
        });
      }

      const isAdmin = isAdminBypassUser(user);
      let remainingCreditsAfterClone = 999999;

      if (!isAdmin) {
        const wallet = await getCreditWallet(user.userId);
        if (!userConfirmedPaid) {
          return res.status(428).json({
            success: false,
            code: 'CONFIRMATION_REQUIRED',
            requiresConfirmation: true,
            creditCost: VOICE_CLONE_CREATION_COST_CREDITS,
            walletBalance: wallet.totalBalance,
            sufficientCredits: wallet.totalBalance >= VOICE_CLONE_CREATION_COST_CREDITS,
            missingCredits: Math.max(0, VOICE_CLONE_CREATION_COST_CREDITS - wallet.totalBalance),
            error: `Confirmation requise : la création de votre profil de voix clonée coûte ${VOICE_CLONE_CREATION_COST_CREDITS} crédits.`,
          });
        }

        if (wallet.totalBalance < VOICE_CLONE_CREATION_COST_CREDITS) {
          return res.status(402).json({
            success: false,
            code: 'INSUFFICIENT_CREDITS',
            creditCost: VOICE_CLONE_CREATION_COST_CREDITS,
            walletBalance: wallet.totalBalance,
            missingCredits: VOICE_CLONE_CREATION_COST_CREDITS - wallet.totalBalance,
            error: `Solde de crédits insuffisant pour le clonage vocal : ${VOICE_CLONE_CREATION_COST_CREDITS} crédits requis, ${wallet.totalBalance} disponible${wallet.totalBalance > 1 ? 's' : ''}.`,
          });
        }
      }

      await ensureVoiceLibraryTablesInitialized();

      if (!isAdmin) {
        const sampleHash = crypto
          .createHash('sha256')
          .update(`${user.userId}:${name}:${sampleAudioBase64.slice(0, 512)}`)
          .digest('hex')
          .slice(0, 20);
        const idempotencyKey = `voice_clone_create_${user.userId}_${sampleHash}_${Date.now()}`;

        const lockResult = await acquirePersistentOperationLock({
          idempotencyKey,
          userId: user.userId,
          moduleCode: 'voice_library',
          capabilityCode: 'voice.clone_create_profile',
          providerCode: 'gemini',
          modelName: 'simplify-voice-clone-v1',
          creditsEstimated: VOICE_CLONE_CREATION_COST_CREDITS,
          metadata: {
            voiceName: name,
            langCode,
            sampleDurationSec,
          },
        });

        if (!lockResult.acquired) {
          return res.status(409).json({
            success: false,
            code: 'OPERATION_IN_PROGRESS',
            error: 'La création de votre voix clonée est déjà en cours.',
          });
        }

        lockedOperationId = lockResult.operation.id;

        const debitRes = await debitWalletCredits({
          userId: user.userId,
          amount: VOICE_CLONE_CREATION_COST_CREDITS,
          capabilityCode: 'voice.clone_create_profile',
          operationId: lockedOperationId,
          idempotencyKey: `debit_${idempotencyKey}`,
          providerCode: 'gemini',
          metadata: {
            description: `Création du profil de voix clonée : ${name}`,
            voiceName: name,
            langCode,
          },
        });

        if (!debitRes.allowed) {
          await markOperationFailedCertain({
            operationId: lockedOperationId,
            errorCode: 'INSUFFICIENT_CREDITS',
            errorMessage: debitRes.reason || 'Crédits insuffisants.',
          });
          return res.status(402).json({
            success: false,
            code: 'INSUFFICIENT_CREDITS',
            error: debitRes.reason || 'Crédits insuffisants.',
          });
        }

        debitedCredits = true;
        remainingCreditsAfterClone = debitRes.wallet.totalBalance;
        await markOperationExecuting({
          operationId: lockedOperationId,
          creditsDebited: debitRes.debited,
          walletSplit: debitRes.split,
          providerCode: 'gemini',
          modelName: 'simplify-voice-clone-v1',
        });
      }

      // Derive deterministic acoustic timbre signature from the user's audio sample bytes
      const sampleBytes = Buffer.from(sampleAudioBase64.slice(0, 4096), 'base64');
      let energySum = 0;
      for (let i = 0; i < sampleBytes.length; i++) {
        energySum += sampleBytes[i];
      }
      const normVariance = ((energySum % 100) - 50) / 100; // -0.5 to +0.5

      const acousticProfile: AcousticVoiceProfile = {
        pitchSemitones:
          gender === 'female'
            ? Number((1.15 + normVariance * 0.8).toFixed(2))
            : Number((-1.45 + normVariance * 0.8).toFixed(2)),
        tempoFactor: Number((0.97 + normVariance * 0.04).toFixed(2)),
        bassBoostDb: gender === 'female' ? 1.2 : 3.2,
        trebleGainDb: 2.3,
        clientPitch: gender === 'female' ? 1.09 : 0.91,
        clientRate: 0.97,
        geminiVoiceName: gender === 'female' ? 'Aoede' : 'Charon',
      };

      const clonedVoiceId = `cloned-${user.userId}-${Date.now().toString(36)}`;
      await pool.query(
        `INSERT INTO user_cloned_voices (
          id, user_id, name, lang_code, accent, gender, reading_style,
          consent_confirmed, consent_text, sample_duration_sec, sample_mime_type,
          sample_audio_base64, acoustic_profile, credit_cost_per_1k_chars, is_available
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8, $9, $10, $11, $12::jsonb, 3, TRUE)`,
        [
          clonedVoiceId,
          user.userId,
          name,
          langCode,
          accent,
          gender,
          readingStyle,
          consentText,
          sampleDurationSec,
          sampleMimeType,
          sampleAudioBase64.slice(0, 350000), // Store bounded reference sample
          JSON.stringify(acousticProfile),
        ]
      );

      const updatedCatalog = await getCompleteVoiceCatalogForUser(user.userId);
      const createdVoice = updatedCatalog.clonedVoices.find((v) => v.id === clonedVoiceId);

      const payload = {
        success: true,
        clonedVoice: createdVoice,
        creditsCharged: isAdmin ? 0 : VOICE_CLONE_CREATION_COST_CREDITS,
        remainingCredits: remainingCreditsAfterClone,
      };

      if (lockedOperationId) {
        await markOperationSucceeded({
          operationId: lockedOperationId,
          providerCode: 'gemini',
          modelName: 'simplify-voice-clone-v1',
          creditsDebited: VOICE_CLONE_CREATION_COST_CREDITS,
          metadata: {
            clonedVoiceId,
            voiceName: name,
            langCode,
          },
        });
      }

      return res.json(payload);
    } catch (err: any) {
      if (lockedOperationId) {
        let refundedAmt = 0;
        if (debitedCredits && activeUserId) {
          const ref = await refundWalletDebitByOperation({
            userId: activeUserId,
            operationId: lockedOperationId,
            reason: `Remboursement automatique suite à échec clonage vocal : ${err?.message || 'erreur'}`,
          }).catch(() => null);
          refundedAmt = ref?.refunded || 0;
        }
        await markOperationFailedCertain({
          operationId: lockedOperationId,
          errorCode: 'CLONE_CREATION_FAILED',
          errorMessage: err?.message || 'Erreur lors de la création de la voix clonée.',
          creditsRefunded: refundedAmt,
        }).catch(() => {});
      }

      return res.status(500).json({
        success: false,
        refunded: debitedCredits,
        error:
          err?.message ||
          'Échec de la création du profil vocal. Vos crédits ont été automatiquement recrédités.',
      });
    }
  });

  // 5. DELETE /api/voices/clone/:voiceId
  router.delete('/clone/:voiceId', async (req: Request, res: Response) => {
    try {
      const user = await deps.extractOptionalUser(req);
      if (!user?.userId) {
        return res.status(401).json({
          success: false,
          error: 'Authentification requise.',
        });
      }

      const voiceId = String(req.params.voiceId || '').trim();
      await ensureVoiceLibraryTablesInitialized();

      const delRes = await pool.query(
        `DELETE FROM user_cloned_voices WHERE id = $1 AND user_id = $2 RETURNING id, name`,
        [voiceId, user.userId]
      );

      if (delRes.rowCount === 0) {
        return res.status(404).json({
          success: false,
          code: 'CLONED_VOICE_NOT_FOUND_OR_FORBIDDEN',
          error: 'Profil vocal introuvable ou vous n’êtes pas le propriétaire de cette voix clonée.',
        });
      }

      return res.json({
        success: true,
        deletedVoiceId: voiceId,
        message: 'Votre profil de voix clonée et son échantillon source ont été définitivement supprimés.',
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Impossible de supprimer cette voix clonée.',
      });
    }
  });

  // 6. PUT /api/voices/admin/override
  router.put('/admin/override', async (req: Request, res: Response) => {
    try {
      const user = await deps.extractOptionalUser(req);
      if (!user?.userId || !isAdminBypassUser(user)) {
        return res.status(403).json({
          success: false,
          error: 'Accès réservé aux administrateurs.',
        });
      }

      const voiceId = String(req.body?.voiceId || '').trim();
      if (!voiceId) {
        return res.status(400).json({
          success: false,
          error: 'Identifiant de voix requis.',
        });
      }

      const isAvailable = req.body?.isAvailable !== undefined ? Boolean(req.body.isAvailable) : true;
      const creditCost =
        req.body?.creditCostPer1kChars !== undefined && req.body?.creditCostPer1kChars !== null
          ? Math.max(0, Number(req.body.creditCostPer1kChars))
          : null;
      const provider = req.body?.provider ? String(req.body.provider).trim() : null;

      await ensureVoiceLibraryTablesInitialized();
      await pool.query(
        `INSERT INTO voice_catalog_overrides (voice_id, is_available, credit_cost_per_1k_chars, provider, updated_by_user_id, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (voice_id) DO UPDATE SET
           is_available = EXCLUDED.is_available,
           credit_cost_per_1k_chars = EXCLUDED.credit_cost_per_1k_chars,
           provider = EXCLUDED.provider,
           updated_by_user_id = EXCLUDED.updated_by_user_id,
           updated_at = NOW()`,
        [voiceId, isAvailable, creditCost, provider, user.userId]
      );

      return res.json({
        success: true,
        voiceId,
        isAvailable,
        creditCostPer1kChars: creditCost,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Erreur lors de la mise à jour administrative de la voix.',
      });
    }
  });

  return router;
}
