import { describe, expect, it } from "vitest";
import { loadConfig, type EnvBindings } from "../../src/config";

function fakeEnv(overrides: Partial<EnvBindings> = {}): EnvBindings {
  return {
    DB: {} as D1Database,
    ...overrides,
  };
}

describe("loadConfig", () => {
  it("defaults to local mock modes", () => {
    const config = loadConfig(fakeEnv());
    expect(config.environment).toBe("local");
    expect(config.gdeltMode).toBe("mock");
    expect(config.aiProvider).toBe("mock");
    expect(config.maxAiConcurrency).toBe(3);
    expect(config.aiBatchSize).toBe(20);
    expect(config.maxAiEnqueuePerRun).toBe(20);
    expect(config.collectorIntervalMinutes).toBe(15);
  });

  it("parses production-like vars", () => {
    const config = loadConfig(
      fakeEnv({
        ENVIRONMENT: "production",
        GDELT_MODE: "real",
        AI_PROVIDER: "real",
        MAX_AI_CONCURRENCY: "5",
        AI_BATCH_SIZE: "50",
        MAX_AI_ENQUEUE_PER_RUN: "30",
        AI_MODEL: "test-model",
      })
    );
    expect(config.environment).toBe("production");
    expect(config.gdeltMode).toBe("real");
    expect(config.aiProvider).toBe("real");
    expect(config.maxAiConcurrency).toBe(5);
    expect(config.aiBatchSize).toBe(50);
    expect(config.maxAiEnqueuePerRun).toBe(30);
    expect(config.aiModel).toBe("test-model");
  });

  it("falls back on invalid numeric env", () => {
    const config = loadConfig(
      fakeEnv({
        MAX_AI_CONCURRENCY: "nope",
        AI_BATCH_SIZE: "0",
      })
    );
    expect(config.maxAiConcurrency).toBe(3);
    expect(config.aiBatchSize).toBe(20);
  });
});
