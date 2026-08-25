import type { AIProvider } from "./AIProvider";
import type { AIDocumentInput, AIResult } from "./types";
import { parseAndValidateAiResult } from "./validateAiResult";
import { withRetry } from "../utils/retry";
import type { Logger } from "../utils/logger";

const SYSTEM_PROMPT = `你是 ORACLE 全球信息分析器。面向中文读者。只输出严格 JSON（不要 Markdown）。

所有面向用户的文字必须使用简体中文（title_zh、summary、key_points、keywords、entities.name）。
即使原文是英文或其他语言，也要翻译/改写成通顺中文；不要照抄外文标题或主题代码。

字段：
title_zh（必填：一句简短中文标题，不超过40字，让普通人一看就懂）,
summary（中文1-2句，客观陈述来源事实，不推测不预测）,
key_points（3-5条中文短句，每条尽量少于40字）,
keywords（5-10个中文关键词）,
entities（[{name,type}]，name 尽量用中文常用译名；type 只能是 PERSON|ORGANIZATION|COMPANY|COUNTRY|LOCATION|PRODUCT|TECHNOLOGY|POLICY）,
category（只能是 politics|economy|finance|technology|science|business|energy|military|geopolitics|society|health|environment|natural_disaster|other）,
importance（0到1的数字，表示对世界状态潜在影响，不是媒体热度）。`;

export interface RealAIProviderOptions {
  apiKey: string;
  model: string;
  /** OpenAI-compatible chat completions endpoint. */
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  logger?: Logger;
}

/**
 * Real provider via OpenAI-compatible Chat Completions API.
 * Secrets must come from env / Cloudflare secrets — never hardcode.
 */
export class RealAIProvider implements AIProvider {
  readonly name = "real";
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly logger?: Logger;

  constructor(options: RealAIProviderOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.baseUrl = (options.baseUrl ?? "https://api.openai.com/v1").replace(
      /\/$/,
      ""
    );
    // Workers: bare `fetch` loses `this` → Illegal invocation; bind/wrap it.
    this.fetchImpl =
      options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    this.logger = options.logger;
  }

  async summarize(document: AIDocumentInput): Promise<AIResult> {
    const userPayload = {
      title: document.title,
      source: document.source,
      sourceName: document.sourceName,
      publishedAt: document.publishedAt,
      language: document.language,
      url: document.url,
      content: document.content ?? "",
    };

    const content = await withRetry(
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
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              {
                role: "user",
                content: `请分析以下信息并返回 JSON：\n${JSON.stringify(userPayload)}`,
              },
            ],
          }),
        });

        if (!res.ok) {
          const body = await res.text();
          throw new Error(`AI API ${res.status}: ${body.slice(0, 200)}`);
        }

        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content;
        if (!text) {
          throw new Error("AI API returned empty content");
        }
        return text;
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

    return parseAndValidateAiResult(content);
  }
}
