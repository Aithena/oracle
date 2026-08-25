import { describe, expect, it } from "vitest";
import {
  parseAndValidateAiResult,
  AiValidationError,
} from "../../src/ai/validateAiResult";
import { MockAIProvider } from "../../src/ai/MockAIProvider";

describe("parseAndValidateAiResult", () => {
  const valid = {
    title_zh: "英伟达宣布人工智能投资",
    summary: "测试摘要。",
    key_points: ["重点一", "重点二", "重点三"],
    keywords: ["人工智能", "科技", "英伟达", "芯片", "投资"],
    entities: [{ name: "英伟达", type: "COMPANY" }],
    category: "technology",
    importance: 0.86,
  };

  it("accepts valid result", () => {
    const result = parseAndValidateAiResult(valid);
    expect(result.category).toBe("technology");
    expect(result.importance).toBe(0.86);
  });

  it("accepts JSON string and strips markdown fences", () => {
    const result = parseAndValidateAiResult(
      `\`\`\`json\n${JSON.stringify(valid)}\n\`\`\``
    );
    expect(result.summary).toBe("测试摘要。");
  });

  it("rejects invalid category", () => {
    expect(() =>
      parseAndValidateAiResult({ ...valid, category: "xxx" })
    ).toThrow(AiValidationError);
  });

  it("rejects importance out of range", () => {
    expect(() =>
      parseAndValidateAiResult({ ...valid, importance: -0.1 })
    ).toThrow(AiValidationError);
    expect(() =>
      parseAndValidateAiResult({ ...valid, importance: 1.2 })
    ).toThrow(AiValidationError);
  });

  it("rejects too few key_points", () => {
    expect(() =>
      parseAndValidateAiResult({ ...valid, key_points: ["a", "b"] })
    ).toThrow(AiValidationError);
  });
});

describe("MockAIProvider", () => {
  it("returns schema-valid output", async () => {
    const provider = new MockAIProvider();
    const { result, call } = await provider.summarize({
      id: "1",
      source: "gdelt_gkg",
      title: "NVIDIA announces AI investment",
      url: "https://example.com/a",
      publishedAt: "2026-08-25T12:00:00.000Z",
      language: "en",
      content: "technology semiconductor",
    });
    expect(result.category).toBe("technology");
    expect(result.key_points.length).toBeGreaterThanOrEqual(3);
    expect(result.keywords.length).toBeGreaterThanOrEqual(5);
    expect(call.messages.map((m) => m.role)).toEqual([
      "system",
      "user",
      "assistant",
    ]);
    expect(call.totalTokens).toBeGreaterThan(0);
  });
});
