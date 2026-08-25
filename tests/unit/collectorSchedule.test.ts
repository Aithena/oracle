import { describe, expect, it } from "vitest";
import {
  collectorIntervalMs,
  msUntilNextCollectorRun,
  nextCollectorRunAt,
} from "../../src/collectors/schedule";

describe("collector schedule", () => {
  it("aligns to 15-minute clock slots", () => {
    const atNoon = Date.parse("2026-08-25T12:00:00.000Z");
    expect(nextCollectorRunAt(atNoon).toISOString()).toBe(
      "2026-08-25T12:15:00.000Z"
    );

    const justBefore = Date.parse("2026-08-25T12:14:59.000Z");
    expect(nextCollectorRunAt(justBefore).toISOString()).toBe(
      "2026-08-25T12:15:00.000Z"
    );

    const onSlot = Date.parse("2026-08-25T12:15:00.000Z");
    expect(nextCollectorRunAt(onSlot).toISOString()).toBe(
      "2026-08-25T12:30:00.000Z"
    );
  });

  it("reports remaining milliseconds until the next slot", () => {
    const now = Date.parse("2026-08-25T12:10:00.000Z");
    expect(collectorIntervalMs(15)).toBe(15 * 60 * 1000);
    expect(msUntilNextCollectorRun(now)).toBe(5 * 60 * 1000);
  });
});
