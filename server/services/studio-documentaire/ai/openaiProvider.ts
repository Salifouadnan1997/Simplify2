/**
 * Simplify Studio Documentaire — Real OpenAI Provider
 * Direct server-side HTTPS calls to OpenAI Chat Completions API.
 * Includes timeout, exponential backoff for 429/5xx, and truncation detection.
 */

import { getOpenAiApiKey } from './aiProviderConfiguration.ts';

export interface ProviderCallRequest {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxOutputTokens: number;
  temperature: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}

export interface ProviderCallResult {
  provider: 'openai' | 'gemini';
  model: string;
  text: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  finishReason: string;
  wasTruncated: boolean;
  durationMs: number;
}

export class StudioProviderError extends Error {
  code: string;
  provider: 'openai' | 'gemini' | 'gateway';
  retryable: boolean;
  statusCode?: number;

  constructor(
    message: string,
    opts: {
      code: string;
      provider: 'openai' | 'gemini' | 'gateway';
      retryable: boolean;
      statusCode?: number;
    }
  ) {
    super(message);
    this.name = 'StudioProviderError';
    this.code = opts.code;
    this.provider = opts.provider;
    this.retryable = opts.retryable;
    this.statusCode = opts.statusCode;
  }
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callOpenAiProvider(req: ProviderCallRequest): Promise<ProviderCallResult> {
  const apiKey = getOpenAiApiKey();
  if (!apiKey) {
    throw new StudioProviderError(
      'Clé OPENAI_API_KEY non configurée sur le serveur.',
      { code: 'OPENAI_NOT_CONFIGURED', provider: 'openai', retryable: false }
    );
  }

  const maxAttempts = 3;
  let lastErr: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const start = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), req.timeoutMs || 90000);

    try {
      const body: Record<string, any> = {
        model: req.model,
        messages: [
          { role: 'system', content: req.systemPrompt },
          { role: 'user', content: req.userPrompt },
        ],
        temperature: req.temperature,
        max_tokens: req.maxOutputTokens,
      };
      if (req.jsonMode) {
        body.response_format = { type: 'json_object' };
      }

      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errPayload = await response.text().catch(() => '');
        const status = response.status;
        const retryable = status === 429 || status >= 500;
        const parsedMsg = (() => {
          try {
            const j = JSON.parse(errPayload);
            return j?.error?.message || `HTTP ${status}`;
          } catch {
            return `HTTP ${status}`;
          }
        })();

        const err = new StudioProviderError(`OpenAI (${req.model}) : ${parsedMsg}`, {
          code: status === 429 ? 'OPENAI_RATE_LIMIT' : status === 401 ? 'OPENAI_AUTH_ERROR' : 'OPENAI_HTTP_ERROR',
          provider: 'openai',
          retryable,
          statusCode: status,
        });

        if (retryable && attempt < maxAttempts) {
          lastErr = err;
          await sleep(1000 * Math.pow(2, attempt - 1));
          continue;
        }
        throw err;
      }

      const data: any = await response.json();
      const choice = data?.choices?.[0];
      const text = String(choice?.message?.content || '').trim();
      const finishReason = String(choice?.finish_reason || 'stop');
      const promptTokens = Number(data?.usage?.prompt_tokens || 0);
      const completionTokens = Number(data?.usage?.completion_tokens || 0);
      const totalTokens = Number(data?.usage?.total_tokens || promptTokens + completionTokens);

      if (!text) {
        throw new StudioProviderError('OpenAI a renvoyé une réponse vide.', {
          code: 'OPENAI_EMPTY_RESPONSE',
          provider: 'openai',
          retryable: true,
        });
      }

      return {
        provider: 'openai',
        model: String(data?.model || req.model),
        text,
        promptTokens,
        completionTokens,
        totalTokens,
        finishReason,
        wasTruncated: finishReason === 'length',
        durationMs: Date.now() - start,
      };
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err instanceof StudioProviderError) {
        if (err.retryable && attempt < maxAttempts) {
          lastErr = err;
          await sleep(1000 * Math.pow(2, attempt - 1));
          continue;
        }
        throw err;
      }
      const isAbort = err?.name === 'AbortError';
      const wrapped = new StudioProviderError(
        isAbort ? `Délai d’attente dépassé pour OpenAI (${req.model}).` : `Erreur réseau OpenAI : ${err?.message || err}`,
        {
          code: isAbort ? 'OPENAI_TIMEOUT' : 'OPENAI_NETWORK_ERROR',
          provider: 'openai',
          retryable: true,
        }
      );
      if (attempt < maxAttempts) {
        lastErr = wrapped;
        await sleep(1200 * attempt);
        continue;
      }
      throw wrapped;
    }
  }

  throw lastErr || new StudioProviderError('Échec OpenAI après plusieurs tentatives.', {
    code: 'OPENAI_FAILED',
    provider: 'openai',
    retryable: false,
  });
}
