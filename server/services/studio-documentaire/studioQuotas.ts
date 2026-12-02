/**
 * Simplify Studio Documentaire — Quotas, Limits & Cost Estimation Adapter
 *
 * Cleanly adapts existing Simplify subscriptions & credit ledger (`src/db/quota.ts`)
 * without altering any existing plan, price, or legacy quota behavior.
 * Available to ALL Simplify users with transparent plan-based ceilings and credit estimates.
 */

import {
  getActiveSubscription,
  getApiCredits,
  isAdminIdentity,
} from '../../../src/db/quota.ts';
import type {
  StudioAiProviderChoice,
  StudioProductionMode,
} from './studioTypes.ts';
import { listStudioProjectsForOwner, listStudioUsageForOwner } from './studioDb.ts';

export interface StudioUserQuotaProfile {
  planKey: string;
  planName: string;
  isAdmin: boolean;
  creditsRemaining: number;
  maxProjects: number;
  maxTargetPages: number;
  maxMonthlyGenerations: number;
  maxFilesPerProject: number;
  maxFileSizeMb: number;
  maxWebResearchPerProject: number;
  currentProjectsCount: number;
  currentMonthlyGenerations: number;
}

export interface StudioGenerationCostEstimate {
  estimatedCredits: number;
  estimatedSections: number;
  estimatedDurationMinutes: number;
  productionMode: StudioProductionMode;
  targetPages: number;
  webResearchEnabled: boolean;
  aiProvider: StudioAiProviderChoice;
  canProceed: boolean;
  blockingReason?: string;
  blockingCode?: 'STUDIO_QUOTA_BLOCKED' | 'INSUFFICIENT_API_CREDITS';
}

export interface StudioCreditCheckResult {
  allowed: boolean;
  isAdmin: boolean;
  creditsRemaining: number;
  requiredCredits: number;
  reason?: string;
}

export async function assertStudioCreditsAvailable(
  userId: number,
  userEmail: string,
  requiredCredits: number
): Promise<StudioCreditCheckResult> {
  const normalizedRequired = Math.max(0, Math.ceil(requiredCredits));
  const isAdmin = isAdminIdentity(userEmail);
  if (isAdmin || normalizedRequired === 0) {
    return {
      allowed: true,
      isAdmin,
      creditsRemaining: isAdmin ? 999999 : 0,
      requiredCredits: normalizedRequired,
    };
  }

  let creditsRemaining = 0;
  try {
    const cred = await getApiCredits(userId);
    creditsRemaining = Number(cred?.balance ?? 0);
  } catch {
    creditsRemaining = 0;
  }

  if (creditsRemaining < normalizedRequired) {
    return {
      allowed: false,
      isAdmin: false,
      creditsRemaining,
      requiredCredits: normalizedRequired,
      reason: `Crédits insuffisants : ${normalizedRequired} crédit(s) requis, ${creditsRemaining} crédit(s) disponible(s).`,
    };
  }

  return {
    allowed: true,
    isAdmin: false,
    creditsRemaining,
    requiredCredits: normalizedRequired,
  };
}

export async function getStudioUserQuotaProfile(
  userId: number,
  userEmail: string
): Promise<StudioUserQuotaProfile> {
  const isAdmin = isAdminIdentity(userEmail);

  let planKey = 'free';
  let planName = 'Gratuit';
  let creditsRemaining = 0;

  try {
    const sub = await getActiveSubscription(userId, userEmail);
    if (sub?.plan) {
      planKey = String((sub.plan as any).slug || (sub.plan as any).name || 'free').toLowerCase();
      planName = String((sub.plan as any).name || 'Gratuit');
    }
  } catch {
    // Fallback to free defaults if subscription lookup fails
  }

  try {
    const cred = await getApiCredits(userId);
    creditsRemaining = Number(cred?.balance ?? 0);
  } catch {
    creditsRemaining = 0;
  }

  const projects = await listStudioProjectsForOwner(userId).catch(() => []);
  const usage = await listStudioUsageForOwner(userId, 5).catch(() => ({
    records: [],
    totals: { totalTokens: 0, totalCredits: 0, totalCostUsd: 0, monthlyJobsCount: 0 },
  }));

  if (isAdmin) {
    return {
      planKey: 'admin',
      planName: 'Administrateur (Illimité)',
      isAdmin: true,
      creditsRemaining: 999999,
      maxProjects: 200,
      maxTargetPages: 150,
      maxMonthlyGenerations: 200,
      maxFilesPerProject: 20,
      maxFileSizeMb: 25,
      maxWebResearchPerProject: 30,
      currentProjectsCount: projects.length,
      currentMonthlyGenerations: usage.totals.monthlyJobsCount,
    };
  }

  const isBusiness = /business|entreprise|team|agency|unlimited|illimit/i.test(planKey + ' ' + planName);
  const isPro = /pro|premium|plus|student|etudiant|standard/i.test(planKey + ' ' + planName);

  if (isBusiness) {
    return {
      planKey,
      planName,
      isAdmin: false,
      creditsRemaining,
      maxProjects: 80,
      maxTargetPages: 150,
      maxMonthlyGenerations: 40,
      maxFilesPerProject: 15,
      maxFileSizeMb: 20,
      maxWebResearchPerProject: 20,
      currentProjectsCount: projects.length,
      currentMonthlyGenerations: usage.totals.monthlyJobsCount,
    };
  }

  if (isPro) {
    return {
      planKey,
      planName,
      isAdmin: false,
      creditsRemaining,
      maxProjects: 30,
      maxTargetPages: 100,
      maxMonthlyGenerations: 15,
      maxFilesPerProject: 10,
      maxFileSizeMb: 15,
      maxWebResearchPerProject: 10,
      currentProjectsCount: projects.length,
      currentMonthlyGenerations: usage.totals.monthlyJobsCount,
    };
  }

  // Free / Starter tier — every Simplify user can access Simplify Studio Documentaire
  return {
    planKey: 'free',
    planName,
    isAdmin: false,
    creditsRemaining,
    maxProjects: 8,
    maxTargetPages: 40,
    maxMonthlyGenerations: 5,
    maxFilesPerProject: 5,
    maxFileSizeMb: 10,
    maxWebResearchPerProject: 5,
    currentProjectsCount: projects.length,
    currentMonthlyGenerations: usage.totals.monthlyJobsCount,
  };
}

export function computeStudioGenerationEstimate(params: {
  quota: StudioUserQuotaProfile;
  targetPages: number;
  sectionCount: number;
  productionMode: StudioProductionMode;
  webResearchEnabled: boolean;
  aiProvider: StudioAiProviderChoice;
}): StudioGenerationCostEstimate {
  const sections = Math.max(4, params.sectionCount || 8);
  const modeMultiplier =
    params.productionMode === 'approfondi'
      ? 2
      : params.productionMode === 'professionnel'
        ? 1.25
        : 0.85;

  const pageFactor = Math.max(1, Math.ceil(params.targetPages / 15));
  const researchExtra = params.webResearchEnabled ? 1 : 0;
  const estimatedCredits = Math.max(
    3,
    Math.round(sections * modeMultiplier + pageFactor + researchExtra)
  );

  const estimatedDurationMinutes = Math.max(
    1,
    Math.ceil((sections * (params.productionMode === 'approfondi' ? 18 : 11)) / 60)
  );

  let canProceed = true;
  let blockingReason: string | undefined;
  let blockingCode: 'STUDIO_QUOTA_BLOCKED' | 'INSUFFICIENT_API_CREDITS' | undefined;

  if (!params.quota.isAdmin) {
    if (params.targetPages > params.quota.maxTargetPages) {
      canProceed = false;
      blockingCode = 'STUDIO_QUOTA_BLOCKED';
      blockingReason = `Votre offre actuelle (${params.quota.planName}) autorise jusqu’à ${params.quota.maxTargetPages} pages par document. Réduisez le volume cible ou passez à un forfait supérieur.`;
    } else if (params.quota.currentMonthlyGenerations >= params.quota.maxMonthlyGenerations) {
      canProceed = false;
      blockingCode = 'STUDIO_QUOTA_BLOCKED';
      blockingReason = `Limite mensuelle atteinte (${params.quota.maxMonthlyGenerations} générations/mois pour l’offre ${params.quota.planName}).`;
    } else if (params.quota.creditsRemaining < estimatedCredits) {
      canProceed = false;
      blockingCode = 'INSUFFICIENT_API_CREDITS';
      blockingReason = `Crédits insuffisants : ${estimatedCredits} crédits estimés, ${params.quota.creditsRemaining} crédit(s) disponible(s).`;
    }
  }

  return {
    estimatedCredits,
    estimatedSections: sections,
    estimatedDurationMinutes,
    productionMode: params.productionMode,
    targetPages: params.targetPages,
    webResearchEnabled: params.webResearchEnabled,
    aiProvider: params.aiProvider,
    canProceed,
    blockingReason,
    blockingCode,
  };
}
