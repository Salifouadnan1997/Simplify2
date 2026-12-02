/**
 * Simplify Studio Documentaire — Configurable AI Model Registry & Cost Estimation
 */

import type {
  StudioAiConcreteProvider,
  StudioAiTaskType,
  StudioProductionMode,
} from '../studioTypes.ts';
import { getGeminiModels, getOpenAiModels } from './aiProviderConfiguration.ts';

export interface SelectedModelPlan {
  provider: StudioAiConcreteProvider;
  model: string;
  fallbackModel?: string;
  maxOutputTokens: number;
  temperature: number;
  usdPer1kInput: number;
  usdPer1kOutput: number;
}

export function resolveModelForTask(params: {
  provider: StudioAiConcreteProvider;
  taskType: StudioAiTaskType;
  productionMode: StudioProductionMode;
  targetWords?: number;
}): SelectedModelPlan {
  const { provider, taskType, productionMode, targetWords } = params;

  const isHeavyReasoning =
    productionMode === 'approfondi' ||
    (productionMode === 'professionnel' &&
      (taskType === 'drafting' || taskType === 'planning' || taskType === 'quality'));

  const computedMaxTokens = targetWords
    ? Math.min(8192, Math.max(1200, Math.ceil(targetWords * 2.1)))
    : taskType === 'drafting'
      ? productionMode === 'approfondi'
        ? 6000
        : productionMode === 'professionnel'
          ? 4000
          : 2500
      : 2800;

  const temperature =
    taskType === 'quality' || taskType === 'analysis' || taskType === 'planning'
      ? 0.25
      : taskType === 'editing'
        ? 0.35
        : 0.45;

  if (provider === 'openai') {
    const models = getOpenAiModels();
    const usePro = isHeavyReasoning;
    const model = usePro ? models.pro : models.fast;
    return {
      provider: 'openai',
      model,
      fallbackModel: usePro ? models.fast : undefined,
      maxOutputTokens: computedMaxTokens,
      temperature,
      usdPer1kInput: usePro ? 0.0025 : 0.00015,
      usdPer1kOutput: usePro ? 0.01 : 0.0006,
    };
  }

  const models = getGeminiModels();
  const usePro = isHeavyReasoning;
  const model = usePro ? models.pro : models.fast;
  return {
    provider: 'gemini',
    model,
    fallbackModel: usePro ? models.fast : 'gemini-2.5-flash',
    maxOutputTokens: computedMaxTokens,
    temperature,
    usdPer1kInput: usePro ? 0.00125 : 0.0001,
    usdPer1kOutput: usePro ? 0.005 : 0.0004,
  };
}

export function estimateCallUsdCost(
  plan: SelectedModelPlan,
  promptTokens: number,
  completionTokens: number
): number {
  const inputCost = (Math.max(0, promptTokens) / 1000) * plan.usdPer1kInput;
  const outputCost = (Math.max(0, completionTokens) / 1000) * plan.usdPer1kOutput;
  return Number((inputCost + outputCost).toFixed(6));
}

export function pickAutoProviderPriority(
  taskType: StudioAiTaskType,
  available: StudioAiConcreteProvider[]
): StudioAiConcreteProvider[] {
  if (available.length <= 1) return available;
  // Use Gemini first for heavy long-context synthesis/research, OpenAI first for structured editing/planning
  if (taskType === 'research_synthesis' || taskType === 'analysis') {
    return available.includes('gemini') ? ['gemini', 'openai'] : available;
  }
  return available.includes('openai') ? ['openai', 'gemini'] : available;
}
