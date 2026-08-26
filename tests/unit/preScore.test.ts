import { describe, expect, it } from "vitest";
import {
  AI_ENQUEUE_MIN_SCORE,
  priorityFromScore,
  scoreSignals,
  selectTopKIndexes,
} from "../../src/processors/filter/preScore";
import {
  filterDocument,
  shouldEnqueueForAi,
} from "../../src/processors/filter/filterDocument";
import { normalizeRawDocument } from "../../src/processors/normalizer/normalizeDocument";

describe("priorityFromScore buckets", () => {
  it("maps 0–49 / 50–79 / 80–100", () => {
    expect(priorityFromScore(0)).toBe("low");
    expect(priorityFromScore(49)).toBe("low");
    expect(priorityFromScore(50)).toBe("normal");
    expect(priorityFromScore(79)).toBe("normal");
    expect(priorityFromScore(80)).toBe("high");
    expect(priorityFromScore(100)).toBe("high");
  });

  it("uses 80 as the AI enqueue floor", () => {
    expect(AI_ENQUEUE_MIN_SCORE).toBe(80);
  });
});

describe("scoreSignals", () => {
  it("keeps generic GKG taxonomy in the low band", () => {
    const scored = scoreSignals({
      title: "foxbaltimore.com — TAX_FNCACT",
      url: "https://foxbaltimore.com/local/prank",
      themes: "TAX_FNCACT;EPU_ECONOMY_HISTORIC",
      content: "Themes: TAX_FNCACT;EPU_ECONOMY_HISTORIC",
      source: "gdelt_gkg",
    });
    expect(scored.score).toBeLessThan(50);
  });

  it("scores mass-violence events as high", () => {
    const scored = scoreSignals({
      title: "USA / CHN (CAMEO 193)",
      url: "https://example.com/evt",
      eventCode: "193",
      goldstein: -10,
      content: "Actors: USA / CHN | Event: CAMEO:193",
      source: "gdelt_events",
    });
    expect(scored.score).toBeGreaterThanOrEqual(80);
  });

  it("does not treat Goldstein 4 alone as high", () => {
    const scored = scoreSignals({
      title: "USA / CAN (CAMEO 043)",
      url: "https://example.com/evt-low",
      eventCode: "043",
      goldstein: 4,
      source: "gdelt_events",
    });
    expect(scored.score).toBeLessThan(80);
  });
});

describe("selectTopKIndexes", () => {
  it("takes highest scores and respects cap", () => {
    const items = [{ score: 90 }, { score: 88 }, { score: 99 }, { score: 70 }];
    const picked = selectTopKIndexes(items, 2, (item) => item.score);
    expect([...picked].sort()).toEqual([0, 2].sort());
  });

  it("enqueues all when candidates are under cap", () => {
    const items = [{ score: 90 }, { score: 88 }];
    expect(selectTopKIndexes(items, 30, (item) => item.score).size).toBe(2);
  });
});

describe("filterDocument score path", () => {
  it("does not enqueue score-equivalent ordinary notes", async () => {
    const doc = await normalizeRawDocument({
      source: "gdelt_gkg",
      sourceId: "4",
      title: "Community bulletin board update",
      url: "https://example.com/local",
      rawPayload: { content: "neighborhood notice" },
    });
    const decision = filterDocument(doc!);
    expect(decision.score).toBeLessThan(50);
    expect(decision.priority).toBe("low");
    expect(shouldEnqueueForAi(decision)).toBe(false);
  });
});
