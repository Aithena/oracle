import { describe, expect, it, vi } from "vitest";
import { createLogger } from "../../src/utils/logger";

describe("createLogger", () => {
  it("emits JSON log lines with base fields", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const logger = createLogger({ service: "oracle" });
    logger.info("hello", { runId: "r1" });

    expect(spy).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(String(spy.mock.calls[0]?.[0]));
    expect(payload.level).toBe("info");
    expect(payload.message).toBe("hello");
    expect(payload.service).toBe("oracle");
    expect(payload.runId).toBe("r1");
    expect(typeof payload.time).toBe("string");

    spy.mockRestore();
  });

  it("child logger merges fields", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const logger = createLogger({ service: "oracle" }).child({ phase: 1 });
    logger.error("boom");

    const payload = JSON.parse(String(spy.mock.calls[0]?.[0]));
    expect(payload.phase).toBe(1);
    expect(payload.level).toBe("error");
    spy.mockRestore();
  });
});
