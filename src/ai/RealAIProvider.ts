import type { AIProvider } from "./AIProvider";
import { AiProviderCallError } from "./AiProviderCallError";
import { buildAiMessages } from "./prompts";
import type { AICallMeta, AIDocumentInput, AIResult } from "./types";
import { parseAndValidateAiResult } from "./validateAiResult";
import { withRetry } from "../utils/retry";
import type { Logger } from "../utils/logger";

export interface RealAIProviderOptions {
  apiKey: string;
  model: string;
  /** Shown in AI call logs (e.g. deepseek / zhipu). */
  name?: string;
  /** OpenAI-compatible chat completions endpoint. */
  baseUrl?: string;
  /** When false, omit response_format json_object (better for some small models). */
  jsonMode?: boolean;
  fetchImpl?: typeof fetch;
  logger?: Logger;
}

interface ChatCompletionResponse {
  model?: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  choices?: Array<{
    finish_reason?: string;
    message?: { content?: string };
  }>;
}

function asTokenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function callMeta(partial: Partial<AICallMeta> & { messages: AICallMeta["messages"] }): AICallMeta {
  return {
    model: partial.model ?? null,
    messages: partial.messages,
    responseText: partial.responseText ?? null,
    promptTokens: partial.promptTokens ?? null,
    completionTokens: partial.completionTokens ?? null,
    totalTokens: partial.totalTokens ?? null,
    durationMs: partial.durationMs ?? 0,
    finishReason: partial.finishReason ?? null,
    httpStatus: partial.httpStatus ?? null,
  };
}

/**
 * Real provider via OpenAI-compatible Chat Completions API.
 * Secrets must come from env / Cloudflare secrets — never hardcode.
 */
export class RealAIProvider implements AIProvider {
  readonly name: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly jsonMode: boolean;
  private readonly fetchImpl: typeof fetch;
  private readonly logger?: Logger;

  constructor(options: RealAIProviderOptions) {
    this.name = options.name ?? "real";
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.baseUrl = (options.baseUrl ?? "https://api.openai.com/v1").replace(
      /\/$/,
      ""
    );
    this.jsonMode = options.jsonMode ?? true;
    // Workers: bare `fetch` loses `this` → Illegal invocation; bind/wrap it.
    this.fetchImpl =
      options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    this.logger = options.logger;
  }

  async summarize(document: AIDocumentInput): Promise<{ result: AIResult; call: AICallMeta }> {
    const messages = buildAiMessages(document);
    const startedMs = Date.now();

    try {
      const payload = await withRetry(
        async () => {
          const res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${this.apiKey}`,
            },
            body: JSON.stringify({
              model: this.model,
              temperature: 0.2,
              ...(this.jsonMode
                ? { response_format: { type: "json_object" } }
                : {}),
              messages,
            }),
          });

          if (!res.ok) {
            const body = await res.text();
            throw new AiProviderCallError(
              `AI API ${res.status}: ${body.slice(0, 200)}`,
              callMeta({
                messages,
                model: this.model,
                responseText: body.slice(0, 8000),
                durationMs: Date.now() - startedMs,
                httpStatus: res.status,
              })
            );
          }

          const data = (await res.json()) as ChatCompletionResponse;
          const text = data.choices?.[0]?.message?.content;
          const usage = data.usage;
          const meta = callMeta({
            messages,
            model: data.model ?? this.model,
            responseText: text ?? null,
            promptTokens: asTokenCount(usage?.prompt_tokens),
            completionTokens: asTokenCount(usage?.completion_tokens),
            totalTokens: asTokenCount(usage?.total_tokens),
            durationMs: Date.now() - startedMs,
            finishReason: data.choices?.[0]?.finish_reason ?? null,
            httpStatus: res.status,
          });

          if (!text) {
            throw new AiProviderCallError("AI API returned empty content", meta);
          }
          return { text, meta };
        },
        {
          attempts: 3,
          delaysMs: [1_000, 2_000, 3_000],
          onRetry: (attempt, error, delayMs) => {
            this.logger?.warn("ai.real.retry", {
              attempt,
              delayMs,
              error: error instanceof Error ? error.message : String(error),
            });
          },
        }
      );

      const conversation: AICallMeta = {
        ...payload.meta,
        messages: [
          ...messages,
          { role: "assistant", content: payload.text },
        ],
        durationMs: Date.now() - startedMs,
      };

      try {
        return {
          result: parseAndValidateAiResult(payload.text),
          call: conversation,
        };
      } catch (error) {
        throw new AiProviderCallError(
          error instanceof Error ? error.message : String(error),
          conversation
        );
      }
    } catch (error) {
      if (error instanceof AiProviderCallError) {
        throw new AiProviderCallError(error.message, {
          ...error.call,
          durationMs: Date.now() - startedMs,
        });
      }
      throw new AiProviderCallError(
        error instanceof Error ? error.message : String(error),
        callMeta({
          messages,
          model: this.model,
          durationMs: Date.now() - startedMs,
        })
      );
    }
  }
}
