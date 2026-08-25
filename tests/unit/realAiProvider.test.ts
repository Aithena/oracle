import { describe, expect, it } from "vitest";
import { RealAIProvider } from "../../src/ai/RealAIProvider";
import { AiProviderCallError } from "../../src/ai/AiProviderCallError";
import valid from "../fixtures/ai/mock-result.json";

const document = {
  id: "1",
  source: "gdelt_gkg",
  title: "NVIDIA announces AI investment",
  url: "https://example.com/a",
  publishedAt: "2026-08-25T12:00:00.000Z",
  language: "en",
};

describe("RealAIProvider", () => {
  it("captures usage tokens and conversation", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          model: "deepseek-chat",
          usage: {
            prompt_tokens: 11,
            completion_tokens: 22,
            total_tokens: 33,
          },
          choices: [
            {
              finish_reason: "stop",
              message: { content: JSON.stringify(valid) },
            },
          ],
        }),
        { status: 200 }
      );

    const provider = new RealAIProvider({
      apiKey: "test",
      model: "deepseek-chat",
      baseUrl: "http://example.test/v1",
      fetchImpl,
    });
    const { result, call } = await provider.summarize(document);
    expect(result.category).toBe("technology");
    expect(call.promptTokens).toBe(11);
    expect(call.completionTokens).toBe(22);
    expect(call.totalTokens).toBe(33);
    expect(call.messages.map((m) => m.role)).toEqual([
      "system",
      "user",
      "assistant",
    ]);
    expect(call.finishReason).toBe("stop");
  });

  it("attaches conversation metadata when the API fails", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response("nope", { status: 500 });
    const provider = new RealAIProvider({
      apiKey: "test",
      model: "deepseek-chat",
      baseUrl: "http://example.test/v1",
      fetchImpl,
    });
    await expect(provider.summarize(document)).rejects.toBeInstanceOf(
      AiProviderCallError
    );
    try {
      await provider.summarize(document);
    } catch (error) {
      expect(error).toBeInstanceOf(AiProviderCallError);
      const call = (error as AiProviderCallError).call;
      expect(call.httpStatus).toBe(500);
      expect(call.messages[0]?.role).toBe("system");
      expect(call.responseText).toContain("nope");
    }
  });
});
