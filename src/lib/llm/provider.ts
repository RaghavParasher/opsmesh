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

export class CircuitOpenError extends Error {
  constructor(provider: string, resetInMs: number) {
    super(`Circuit breaker OPEN for ${provider}; retry in ${resetInMs}ms`);
    this.name = "CircuitOpenError";
  }
}

export interface CircuitSnapshot {
  provider: string;
  state: "closed" | "open" | "half_open";
  consecutiveFailures: number;
  openedAt?: number;
}

class CircuitBreaker {
  private state: "closed" | "open" | "half_open" = "closed";
  private consecutiveFailures = 0;
  private openedAt?: number;
  private readonly provider: string;
  private readonly threshold: number;
  private readonly cooldownMs: number;

  constructor(provider: string, threshold = 3, cooldownMs = 15_000) {
    this.provider = provider;
    this.threshold = threshold;
    this.cooldownMs = cooldownMs;
  }

  canExecute(): void {
    if (this.state === "closed" || this.state === "half_open") return;
    const elapsed = Date.now() - (this.openedAt ?? 0);
    if (elapsed >= this.cooldownMs) {
      this.state = "half_open";
      return;
    }
    throw new CircuitOpenError(this.provider, this.cooldownMs - elapsed);
  }

  recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.state = "closed";
    this.openedAt = undefined;
  }

  recordFailure(): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.threshold) {
      this.state = "open";
      this.openedAt = Date.now();
    }
  }

  snapshot(): CircuitSnapshot {
    return {
      provider: this.provider,
      state: this.state,
      consecutiveFailures: this.consecutiveFailures,
      openedAt: this.openedAt
    };
  }
}

const circuitRegistry = new Map<string, CircuitBreaker>([
  ["gemini", new CircuitBreaker("gemini")],
  ["openai", new CircuitBreaker("openai")],
  ["replay", new CircuitBreaker("replay")]
]);

export function getCircuitStates(): CircuitSnapshot[] {
  return Array.from(circuitRegistry.values()).map((cb) => cb.snapshot());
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
      if (err instanceof CircuitOpenError || attempt >= maxAttempts) break;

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
  const breaker = circuitRegistry.get(shouldUseReplay ? "replay" : params.provider);
  let schemaRepairHint = "";

  const { result, attempts } = await withRetryBackoff(
    async (attempt) => {
      breaker?.canExecute();

      if (params.injectRateLimitOnFirstAttempt && attempt === 1) {
        throw new RateLimitError(
          "HTTP 429 Too Many Requests from upstream model gateway (simulated fault)",
          550
        );
      }

      if (shouldUseReplay) {
        await sleep(280);
        const raw = params.replayBuilder();
        const validated = params.schema.parse(raw);
        const tokensUsed = 480 + Math.floor(Math.random() * 240);
        breaker?.recordSuccess();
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

      const promptWithRepair = schemaRepairHint
        ? `${params.userPrompt}\n\n[PREVIOUS ATTEMPT SCHEMA REPAIR]\n${schemaRepairHint}`
        : params.userPrompt;

      try {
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
                  parts: [{ text: promptWithRepair }]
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
          breaker?.recordSuccess();
          return {
            data: validated,
            tokensUsed,
            estimatedCostUsd: Number((tokensUsed * 0.0000004).toFixed(6)),
            modelUsed: model
          };
        }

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
              { role: "user", content: promptWithRepair }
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
        breaker?.recordSuccess();
        return {
          data: validated,
          tokensUsed,
          estimatedCostUsd: Number((tokensUsed * 0.0000006).toFixed(6)),
          modelUsed: model
        };
      } catch (err) {
        if (err instanceof z.ZodError) {
          schemaRepairHint = `Your previous JSON failed schema validation: ${err.issues
            .map((iss) => `${iss.path.join(".")}: ${iss.message}`)
            .join("; ")}. Fix and return valid JSON only.`;
        } else if (!(err instanceof RateLimitError)) {
          breaker?.recordFailure();
        }
        throw err;
      }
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
