import { authService } from './authService';

export type PlanType = 'free' | 'pro' | 'business';

// We keep PlanLimits type for UI typing, but limits now come from backend
export interface PlanLimits {
  name: string;
  maxDocuments: number | 'unlimited';
  maxSharedFlipbooks: number | 'unlimited';
  maxAssistantRequests: number | 'unlimited';
  maxAudioRequests: number | 'unlimited';
  maxOcrRequests: number | 'unlimited';
  maxCoverGenerations: number | 'unlimited';
  maxAnalysisRequests: number | 'unlimited';
  maxTtsRequests: number | 'unlimited';
  hasCollaboration: boolean;
  hasWatermark: boolean;
}

export type QuotaFeature = 
  | 'assistant' 
  | 'audio' 
  | 'ocr' 
  | 'cover' 
  | 'analysis' 
  | 'tts' 
  | 'documents' 
  | 'flipbooks';

export interface QuotaUsage {
  monthYear: string;
  assistant: number;
  audio: number;
  ocr: number;
  cover: number;
  analysis: number;
  tts: number;
  flipbooks: number;
}

function getCurrentMonthYear(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// In-memory cache to avoid blocking UI unnecessarily, but we always fetch fresh when checking quota
let cachedUsage: any = null;

export function getCurrentPlan(): PlanType {
  if (typeof window !== 'undefined') {
    return (localStorage.getItem("simplify_plan") as PlanType) || 'free';
  }
  return 'free';
}

export async function setPlan(plan: PlanType) {
  if (typeof window !== 'undefined') {
    localStorage.setItem("simplify_plan", plan);
  }
}

export async function syncQuotasFromServer(): Promise<any> {
  try {
    const token = await authService.getFreshToken();
    if (!token) return null;
    const res = await fetch('/api/usage', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.success) {
      cachedUsage = data;
      if (data.plan) {
         localStorage.setItem("simplify_plan", data.plan);
      }
      return data;
    }
  } catch (err) {
    console.error("Error syncing quotas from server:", err);
  }
  return null;
}

export async function getUsage(): Promise<QuotaUsage> {
  const data = await syncQuotasFromServer();
  const currentMonthYear = getCurrentMonthYear();
  
  if (data && data.usage) {
    return {
      monthYear: currentMonthYear,
      assistant: data.usage.assistant || 0,
      audio: data.usage.audio || 0,
      ocr: data.usage.ocr || 0,
      cover: data.usage.cover || 0,
      analysis: data.usage.pdfAnalysis || 0,
      tts: data.usage.tts || 0,
      flipbooks: 0 // handled via docs length in checkQuota
    };
  }
  
  // Fallback if offline
  return {
    monthYear: currentMonthYear,
    assistant: 0, audio: 0, ocr: 0, cover: 0, analysis: 0, tts: 0, flipbooks: 0
  };
}

export async function incrementUsage(feature: QuotaFeature) {
  // Frontend doesn't do real increments anymore! 
  // It relies on backend /api/usage to be the single source of truth.
  await syncQuotasFromServer();
  return await getUsage();
}

export async function checkQuota(feature: QuotaFeature, currentDocsOrLinksCount: number = 0): Promise<{ allowed: boolean; reason?: string }> {
  const cachedUser = authService.getCachedUser();
  if (cachedUser?.role === 'admin') {
    return { allowed: true };
  }

  const data = await syncQuotasFromServer();
  if (!data || !data.limits) {
    // If backend is unreachable, we fallback to a safe fail or allow?
    // We can assume allowed and let the actual API endpoint block it and return 403.
    return { allowed: true };
  }
  
  const limits = data.limits;
  const usage = data.usage;
  
  if (feature === 'documents') {
    return { allowed: true };
  }
  if (feature === 'flipbooks') {
    if (limits.maxSharedFlipbooks === -1) return { allowed: true };
    if (currentDocsOrLinksCount >= limits.maxSharedFlipbooks) {
      return { allowed: false, reason: `Vous avez atteint la limite de ${limits.maxSharedFlipbooks} Flipbooks partagés de votre abonnement.` };
    }
    return { allowed: true };
  }
  
  const limitMap: Record<string, number> = {
    'assistant': limits.maxAssistantRequests,
    'audio': limits.maxAudioRequests,
    'ocr': limits.maxOcrRequests,
    'cover': limits.maxCoverGenerations,
    'analysis': limits.maxPdfAnalysis,
    'tts': limits.maxTtsRequests
  };
  
  const usageMap: Record<string, number> = {
    'assistant': usage.assistant,
    'audio': usage.audio,
    'ocr': usage.ocr,
    'cover': usage.cover,
    'analysis': usage.pdfAnalysis,
    'tts': usage.tts
  };
  
  const limit = limitMap[feature];
  const used = usageMap[feature] || 0;
  
  if (limit === -1) return { allowed: true };
  
  if (used >= limit) {
    if (limit === 0) {
      return { allowed: false, reason: `La fonctionnalité "${feature}" n'est pas incluse dans votre abonnement.` };
    }
    return { allowed: false, reason: `Vous avez épuisé vos ${limit} requêtes pour cette fonctionnalité ce mois-ci.` };
  }
  
  return { allowed: true };
}
