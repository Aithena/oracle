import { describe, expect, it } from "vitest";
import { normalizeRawDocument } from "../../src/processors/normalizer/normalizeDocument";
import { titleSimilarity } from "../../src/processors/dedup/dedup";
import { filterDocument, shouldEnqueueForAi } from "../../src/processors/filter/filterDocument";

describe("normalizeRawDocument", () => {
  it("normalizes valid record and hashes content", async () => {
    const doc = await normalizeRawDocument({
      source: "gdelt_gkg",
      sourceId: "1",
      title: "Hello",
      url: "https://example.com/x",
      publishedAt: "20260825120000",
      language: "EN",
      rawPayload: { content: "body", sourceName: "Wire" },
    });
    expect(doc).not.toBeNull();
    expect(doc?.publishedAt).toBe("2026-08-25T12:00:00.000Z");
    expect(doc?.language).toBe("en");
    expect(doc?.contentHash).toHaveLength(64);
  });

  it("rejects invalid url", async () => {
    const doc = await normalizeRawDocument({
      source: "gdelt_gkg",
      sourceId: "1",
      title: "Hello",
      url: "notaurl",
    });
    expect(doc).toBeNull();
  });
});

describe("titleSimilarity", () => {
  it("detects near-duplicate titles", () => {
    const score = titleSimilarity(
      "NVIDIA announces AI investment",
      "NVIDIA announces new AI investment"
    );
    expect(score).toBeGreaterThan(0.7);
  });
});

describe("filterDocument", () => {
  it("marks entertainment as low priority but accept", async () => {
    const doc = await normalizeRawDocument({
      source: "gdelt_gkg",
      sourceId: "1",
      title: "Celebrity gossip entertainment news",
      url: "https://example.com/celeb",
      rawPayload: { content: "entertainment celebrity" },
    });
    expect(doc).not.toBeNull();
    const decision = filterDocument(doc!);
    expect(decision.accept).toBe(true);
    expect(decision.priority).toBe("low");
    expect(shouldEnqueueForAi(decision)).toBe(false);
  });

  it("queues technology and geopolitics as high value", async () => {
    const tech = await normalizeRawDocument({
      source: "gdelt_gkg",
      sourceId: "2",
      title: "NVIDIA announces AI investment",
      url: "https://example.com/tech",
      rawPayload: { content: "technology semiconductor" },
    });
    const decision = filterDocument(tech!);
    expect(decision.priority).toBe("high");
    expect(decision.score).toBeGreaterThanOrEqual(80);
    expect(shouldEnqueueForAi(decision)).toBe(true);
  });

  it("queues high-impact CAMEO / Goldstein events", async () => {
    const doc = await normalizeRawDocument({
      source: "gdelt_events",
      sourceId: "3",
      title: "USA / CHN (CAMEO 193)",
      url: "https://example.com/evt",
      rawPayload: { eventCode: "193", goldstein: "-10.0", content: "fight" },
    });
    const decision = filterDocument(doc!);
    expect(decision.priority).toBe("high");
    expect(decision.score).toBeGreaterThanOrEqual(80);
    expect(shouldEnqueueForAi(decision)).toBe(true);
  });

  it("does not queue ordinary local notes", async () => {
    const doc = await normalizeRawDocument({
      source: "gdelt_gkg",
      sourceId: "4",
      title: "Community bulletin board update",
      url: "https://example.com/local",
      rawPayload: { content: "neighborhood notice" },
    });
    const decision = filterDocument(doc!);
    expect(decision.accept).toBe(true);
    expect(decision.priority).toBe("low");
    expect(decision.score).toBeLessThan(50);
    expect(shouldEnqueueForAi(decision)).toBe(false);
  });
});
