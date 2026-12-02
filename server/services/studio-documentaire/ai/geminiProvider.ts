/**
 * Simplify Studio Documentaire — Real Google Gemini Provider
 * Uses @google/genai SDK server-side with timeouts, backoff retry,
 * 404 model fallback resilience, and truncation detection.
 */

import { GoogleGenAI } from '@google/genai';
import { getGeminiApiKey } from './aiProviderConfiguration.ts';
import {
  StudioProviderError,
  type ProviderCallRequest,
  type ProviderCallResult,
} from './openaiProvider.ts';

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function estimateTokensFallback(text: string): number {
  return Math.max(1, Math.ceil(String(text || '').length / 4));
}

export async function callGeminiProvider(
  req: ProviderCallRequest & { fallbackModel?: string }
): Promise<ProviderCallResult> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new StudioProviderError(
      'Clé GEMINI_API_KEY non configurée sur le serveur.',
      { code: 'GEMINI_NOT_CONFIGURED', provider: 'gemini', retryable: false }
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const candidateModels = Array.from(
    new Set([req.model, req.fallbackModel, 'gemini-flash-latest'].filter(Boolean) as string[])
  );

  let lastError: Error | null = null;

  for (const modelName of candidateModels) {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const start = Date.now();
      const timeoutMs = req.timeoutMs || 95000;

      try {
        const generatePromise = ai.models.generateContent({
          model: modelName,
          contents: req.userPrompt,
          config: {
            systemInstruction: req.systemPrompt,
            temperature: req.temperature,
            maxOutputTokens: req.maxOutputTokens,
            ...(req.jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        });

        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(
            () =>
              reject(
                new StudioProviderError(`Délai d’attente dépassé pour Gemini (${modelName}).`, {
                  code: 'GEMINI_TIMEOUT',
                  provider: 'gemini',
                  retryable: true,
                })
              ),
            timeoutMs
          )
        );

        const response: any = await Promise.race([generatePromise, timeoutPromise]);
        const text = String(response?.text || '').trim();
        const finishReason = String(
          response?.candidates?.[0]?.finishReason || 'STOP'
        );

        if (!text) {
          throw new StudioProviderError(`Gemini (${modelName}) a renvoyé une réponse vide.`, {
            code: 'GEMINI_EMPTY_RESPONSE',
            provider: 'gemini',
            retryable: true,
          });
        }

        const usage = response?.usageMetadata || {};
        const promptTokens = Number(
          usage.promptTokenCount || estimateTokensFallback(req.systemPrompt + req.userPrompt)
        );
        const completionTokens = Number(
          usage.candidatesTokenCount || estimateTokensFallback(text)
        );
        const totalTokens = Number(usage.totalTokenCount || promptTokens + completionTokens);

        return {
          provider: 'gemini',
          model: modelName,
          text,
          promptTokens,
          completionTokens,
          totalTokens,
          finishReason,
          wasTruncated: finishReason === 'MAX_TOKENS',
          durationMs: Date.now() - start,
        };
      } catch (err: any) {
        const rawMsg = String(err?.message || err || '');
        const status = Number(err?.status || err?.statusCode || 0);

        // 404 model unavailable -> immediately try next fallback alias
        if (status === 404 || /not found|404|unsupported model/i.test(rawMsg)) {
          lastError = new StudioProviderError(`Modèle Gemini indisponible (${modelName}) : ${rawMsg}`, {
            code: 'GEMINI_MODEL_NOT_FOUND',
            provider: 'gemini',
            retryable: false,
            statusCode: 404,
          });
          break;
        }

        const retryable =
          status === 429 ||
          status >= 500 ||
          /429|quota|rate|temporarily|unavailable|timeout|network/i.test(rawMsg);

        const wrapped =
          err instanceof StudioProviderError
            ? err
            : new StudioProviderError(`Gemini (${modelName}) : ${rawMsg}`, {
                code: status === 429 ? 'GEMINI_RATE_LIMIT' : 'GEMINI_ERROR',
                provider: 'gemini',
                retryable,
                statusCode: status || undefined,
              });

        if (retryable && attempt < maxAttempts) {
          lastError = wrapped;
          await sleep(1100 * Math.pow(2, attempt - 1));
          continue;
        }

        lastError = wrapped;
        if (status === 401 || status === 403 || /API key not valid/i.test(rawMsg)) {
          throw wrapped;
        }
        break;
      }
    }
  }

  throw (
    lastError ||
    new StudioProviderError('Échec de génération sur Google Gemini.', {
      code: 'GEMINI_FAILED',
      provider: 'gemini',
      retryable: false,
    })
  );
}
