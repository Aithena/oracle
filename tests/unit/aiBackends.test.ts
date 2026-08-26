import { describe, expect, it } from "vitest";
import {
  getBackendDefinition,
  isAiBackendId,
  resolveModelForBackend,
} from "../../src/ai/backends";
import { createAIProvider } from "../../src/ai/createAIProvider";
import type { AppConfig } from "../../src/config";

function baseConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    environment: "local",
    gdeltMode: "mock",
    aiProvider: "mock",
    maxAiConcurrency: 3,
    aiBatchSize: 20,
    collectorIntervalMinutes: 15,
    ...overrides,
  };
}

describe("ai backends", () => {
  it("includes zhipu glm-4.7-flash", () => {
    const zhipu = getBackendDefinition("zhipu");
    expect(zhipu?.defaultModel).toBe("glm-4.7-flash");
    expect(zhipu?.models.some((m) => m.id === "glm-4.7-flash")).toBe(true);
    expect(isAiBackendId("zhipu")).toBe(true);
  });

  it("falls back to default model when unknown", () => {
    const deepseek = getBackendDefinition("deepseek")!;
    expect(resolveModelForBackend(deepseek, "nope")).toBe("deepseek-chat");
  });

  it("creates zhipu real provider", () => {
    const provider = createAIProvider(
      baseConfig({
        aiProvider: "real",
        zhipuApiKey: "zp-test",
      }),
      undefined,
      { backend: "zhipu", model: "glm-4.7-flash" }
    );
    expect(provider.name).toBe("zhipu");
  });

  it("requires zhipu key", () => {
    expect(() =>
      createAIProvider(baseConfig({ aiProvider: "real" }), undefined, {
        backend: "zhipu",
        model: "glm-4.7-flash",
      })
    ).toThrow(/ZHIPU_API_KEY/);
  });
});
