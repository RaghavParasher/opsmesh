import { z } from "zod";
import type { ProviderMode } from "@/lib/types";

export class RateLimitError extends Error {
  readonly retryAfterMs: number;
  constructor(message: string, retryAfterMs = 600) {
    super(message);
    this.name = "RateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  onRetry?: (attempt: number, delayMs: number, error: Error) => void | Promise<void>;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes an async operation with capped exponential backoff + jitter.
 * Retries on RateLimitError (429) or transient schema/network failures.
 */
export async function withRetryBackoff<T>(
  fn: (attempt: number) => Promise<T>,
  opts: RetryOptions = {}
): Promise<{ result: T; attempts: number }> {
  const maxAttempts = opts.maxAttempts ?? 3;
  const baseDelayMs = opts.baseDelayMs ?? 350;
  let lastError: Error = new Error("Unknown execution failure");

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await fn(attempt);
      return { result, attempts: attempt };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt >= maxAttempts) break;

      const jitter = Math.floor(Math.random() * 140);
      const explicitWait =
        err instanceof RateLimitError ? err.retryAfterMs : baseDelayMs * 2 ** (attempt - 1);
      const delayMs = Math.min(2500, explicitWait + jitter);

      if (opts.onRetry) {
        await opts.onRetry(attempt, delayMs, lastError);
      }
      await sleep(delayMs);
    }
  }

  throw lastError;
}

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      return JSON.parse(fenced[1].trim());
    }
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Model response did not contain valid JSON");
  }
}

export interface StructuredLlmCall<T> {
  provider: ProviderMode;
  apiKey?: string;
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodSchema<T>;
  replayBuilder: () => T;
  injectRateLimitOnFirstAttempt?: boolean;
  onRetry?: (attempt: number, delayMs: number, error: Error) => void | Promise<void>;
}

export interface StructuredLlmResponse<T> {
  data: T;
  attempts: number;
  tokensUsed: number;
  estimatedCostUsd: number;
  modelUsed: string;
}

export async function callStructuredAgent<T>(
  params: StructuredLlmCall<T>
): Promise<StructuredLlmResponse<T>> {
  const effectiveKey =
    params.apiKey?.trim() ||
    (params.provider === "gemini"
      ? process.env.GEMINI_API_KEY
      : params.provider === "openai"
      ? process.env.OPENAI_API_KEY
      : undefined);

  const shouldUseReplay = params.provider === "replay" || !effectiveKey;

  const { result, attempts } = await withRetryBackoff(
    async (attempt) => {
      if (params.injectRateLimitOnFirstAttempt && attempt === 1) {
        throw new RateLimitError(
          "HTTP 429 Too Many Requests from upstream model gateway (simulated fault)",
          550
        );
      }

      if (shouldUseReplay) {
        await sleep(320);
        const raw = params.replayBuilder();
        const validated = params.schema.parse(raw);
        const tokensUsed = 480 + Math.floor(Math.random() * 240);
        return {
          data: validated,
          tokensUsed,
          estimatedCostUsd: Number((tokensUsed * 0.00000035).toFixed(6)),
          modelUsed:
            params.provider === "replay"
              ? "opsmesh-replay-v1"
              : `${params.provider}-fallback-replay`
        };
      }

      if (params.provider === "gemini") {
        const model = process.env.OPSMESH_GEMINI_MODEL || "gemini-2.5-flash";
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          effectiveKey
        )}`;

        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: params.systemPrompt }]
            },
            contents: [
              {
                role: "user",
                parts: [{ text: params.userPrompt }]
              }
            ],
            generationConfig: {
              temperature: 0.15,
              responseMimeType: "application/json"
            }
          })
        });

        if (res.status === 429) {
          throw new RateLimitError("Gemini API 429 rate limit exceeded", 900);
        }
        if (!res.ok) {
          const errBody = await res.text();
          throw new Error(`Gemini API error (${res.status}): ${errBody.slice(0, 220)}`);
        }

        const payload = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          usageMetadata?: { totalTokenCount?: number };
        };
        const text = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        const parsed = extractJsonObject(text);
        const validated = params.schema.parse(parsed);
        const tokensUsed = payload.usageMetadata?.totalTokenCount ?? 650;
        return {
          data: validated,
          tokensUsed,
          estimatedCostUsd: Number((tokensUsed * 0.0000004).toFixed(6)),
          modelUsed: model
        };
      }

      // OpenAI JSON mode
      const model = process.env.OPSMESH_OPENAI_MODEL || "gpt-4o-mini";
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${effectiveKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.15,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: params.systemPrompt },
            { role: "user", content: params.userPrompt }
          ]
        })
      });

      if (res.status === 429) {
        throw new RateLimitError("OpenAI API 429 rate limit exceeded", 900);
      }
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`OpenAI API error (${res.status}): ${errBody.slice(0, 220)}`);
      }

      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { total_tokens?: number };
      };
      const text = payload.choices?.[0]?.message?.content ?? "";
      const parsed = extractJsonObject(text);
      const validated = params.schema.parse(parsed);
      const tokensUsed = payload.usage?.total_tokens ?? 680;
      return {
        data: validated,
        tokensUsed,
        estimatedCostUsd: Number((tokensUsed * 0.0000006).toFixed(6)),
        modelUsed: model
      };
    },
    {
      maxAttempts: 3,
      baseDelayMs: 400,
      onRetry: params.onRetry
    }
  );

  return {
    ...result,
    attempts
  };
}
