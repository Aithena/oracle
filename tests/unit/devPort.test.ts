import { describe, expect, it } from "vitest";
import { createServer } from "node:net";
import {
  DEFAULT_DEV_PORT,
  findOpenPort,
  resolvePreferredPort,
} from "../../scripts/findOpenPort";

describe("dev port selection", () => {
  it("defaults to 18803", () => {
    expect(DEFAULT_DEV_PORT).toBe(18803);
    expect(resolvePreferredPort(undefined)).toBe(18803);
    expect(resolvePreferredPort("19000")).toBe(19000);
  });

  it("walks upward when preferred port is busy", async () => {
    const blocker = createServer();
    await new Promise<void>((resolve, reject) => {
      blocker.once("error", reject);
      blocker.listen(29111, "127.0.0.1", () => resolve());
    });

    try {
      const port = await findOpenPort(29111, 5);
      expect(port).toBeGreaterThan(29111);
    } finally {
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
    }
  });
});
