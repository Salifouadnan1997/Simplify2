/**
 * Simplify Studio Documentaire — Server-side AI Provider Configuration
 * Reads secrets exclusively from process.env (never exposed to frontend).
 */

import type { StudioAiConcreteProvider } from '../studioTypes.ts';

export interface ProviderConfigStatus {
  provider: StudioAiConcreteProvider;
  label: string;
  configured: boolean;
  envVarName: string;
  fastModel: string;
  proModel: string;
}

export interface StudioAiConfigurationSnapshot {
  openai: ProviderConfigStatus;
  gemini: ProviderConfigStatus;
  anyConfigured: boolean;
  availableProviders: StudioAiConcreteProvider[];
  missingEnvVars: string[];
}

function readCleanSecret(val: string | undefined): string {
  const s = String(val || '').trim();
  if (!s || /^MY_[A-Z_]+$/i.test(s) || s === 'replace_me') return '';
  return s;
}

export function getOpenAiApiKey(): string {
  return readCleanSecret(process.env.OPENAI_API_KEY);
}

export function getGeminiApiKey(): string {
  return readCleanSecret(process.env.GEMINI_API_KEY) || readCleanSecret(process.env.API_KEY);
}

export function getOpenAiModels(): { fast: string; pro: string } {
  return {
    fast: String(process.env.OPENAI_MODEL_FAST || 'gpt-4o-mini').trim(),
    pro: String(process.env.OPENAI_MODEL_PRO || 'gpt-4o').trim(),
  };
}

export function getGeminiModels(): { fast: string; pro: string } {
  return {
    fast: String(process.env.GEMINI_STUDIO_MODEL_FAST || 'gemini-flash-latest').trim(),
    pro: String(process.env.GEMINI_STUDIO_MODEL_PRO || 'gemini-2.5-pro').trim(),
  };
}

export function getStudioAiConfigurationStatus(): StudioAiConfigurationSnapshot {
  const openaiConfigured = Boolean(getOpenAiApiKey());
  const geminiConfigured = Boolean(getGeminiApiKey());
  const openaiModels = getOpenAiModels();
  const geminiModels = getGeminiModels();

  const availableProviders: StudioAiConcreteProvider[] = [];
  const missingEnvVars: string[] = [];

  if (openaiConfigured) {
    availableProviders.push('openai');
  } else {
    missingEnvVars.push('OPENAI_API_KEY');
  }

  if (geminiConfigured) {
    availableProviders.push('gemini');
  } else {
    missingEnvVars.push('GEMINI_API_KEY');
  }

  return {
    openai: {
      provider: 'openai',
      label: 'OpenAI (GPT)',
      configured: openaiConfigured,
      envVarName: 'OPENAI_API_KEY',
      fastModel: openaiModels.fast,
      proModel: openaiModels.pro,
    },
    gemini: {
      provider: 'gemini',
      label: 'Google Gemini',
      configured: geminiConfigured,
      envVarName: 'GEMINI_API_KEY',
      fastModel: geminiModels.fast,
      proModel: geminiModels.pro,
    },
    anyConfigured: availableProviders.length > 0,
    availableProviders,
    missingEnvVars,
  };
}
