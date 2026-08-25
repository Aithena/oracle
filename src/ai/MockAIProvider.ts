import type { AIProvider } from "./AIProvider";
import type { AICallMeta, AIDocumentInput, AIResult, Category } from "./types";
import { buildAiMessages, estimateTokens } from "./prompts";
import { parseAndValidateAiResult } from "./validateAiResult";

function inferCategory(text: string): Category {
  const t = text.toLowerCase();
  if (/(war|military|missile|army)/.test(t)) return "military";
  if (/(election|president|parliament|politics)/.test(t)) return "politics";
  if (/(bank|rate|finance|stock|market)/.test(t)) return "finance";
  if (/(economy|inflation|gdp|trade)/.test(t)) return "economy";
  if (/(climate|environment|emission)/.test(t)) return "environment";
  if (/(earthquake|flood|hurricane|disaster)/.test(t)) return "natural_disaster";
  if (/(health|hospital|virus|vaccine)/.test(t)) return "health";
  if (/(science|research|space)/.test(t)) return "science";
  if (/(energy|oil|gas|nuclear power)/.test(t)) return "energy";
  if (/(geopolit|diplomacy|sanction)/.test(t)) return "geopolitics";
  if (/(ai|tech|software|semiconductor|nvidia|chip)/.test(t)) return "technology";
  if (/(company|business|corp|startup)/.test(t)) return "business";
  return "other";
}

/**
 * Deterministic mock provider for local development (no network).
 */
export class MockAIProvider implements AIProvider {
  readonly name = "mock";

  async summarize(document: AIDocumentInput): Promise<{ result: AIResult; call: AICallMeta }> {
    const startedMs = Date.now();
    const haystack = `${document.title} ${document.content ?? ""} ${document.sourceName ?? ""}`;
    const category = inferCategory(haystack);
    const tokens = document.title
      .split(/[^\p{L}\p{N}]+/u)
      .map((t) => t.trim())
      .filter((t) => t.length > 1)
      .slice(0, 5);

    const keywords = [
      ...tokens,
      category,
      document.source,
      "oracle",
      "mock",
    ].slice(0, 8);

    while (keywords.length < 5) {
      keywords.push(`kw${keywords.length + 1}`);
    }

    const result = parseAndValidateAiResult({
      title_zh: `（模拟）${document.title.slice(0, 40)}`,
      summary: `（模拟）来源报道称：${document.title}。`,
      key_points: [
        `标题：${document.title.slice(0, 30)}`,
        `来源标识：${document.source}`,
        `发布时间：${document.publishedAt}`,
      ],
      keywords,
      entities: [
        {
          name: tokens[0] ?? "Unknown",
          type: "ORGANIZATION" as const,
        },
        {
          name: document.sourceName ?? document.source,
          type: "ORGANIZATION" as const,
        },
      ],
      category,
      importance:
        category === "other" || category === "society" ? 0.35 : 0.72,
    });

    const responseText = JSON.stringify(result);
    const messages = [
      ...buildAiMessages(document),
      { role: "assistant" as const, content: responseText },
    ];
    const promptTokens = estimateTokens(
      messages
        .filter((m) => m.role !== "assistant")
        .map((m) => m.content)
        .join("\n")
    );
    const completionTokens = estimateTokens(responseText);

    return {
      result,
      call: {
        model: "mock",
        messages,
        responseText,
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
        durationMs: Math.max(1, Date.now() - startedMs),
        finishReason: "stop",
        httpStatus: 200,
      },
    };
  }
}
