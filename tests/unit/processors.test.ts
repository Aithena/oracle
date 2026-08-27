import { describe, expect, it } from "vitest";
import { normalizeRawDocument } from "../../src/processors/normalizer/normalizeDocument";
import {
  collapseSimilarArticles,
  isSameStory,
  titleSimilarity,
  titlesNearDuplicate,
} from "../../src/processors/dedup/dedup";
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
    expect(
      titlesNearDuplicate(
        "NVIDIA announces AI investment",
        "NVIDIA announces new AI investment"
      )
    ).toBe(true);
  });

  it("matches Chinese headlines that only differ by a few characters", () => {
    expect(
      titlesNearDuplicate(
        "911主谋哈立德·谢赫·穆罕默德审判日期确定",
        "911恐袭主谋审判日期确定"
      )
    ).toBe(true);
  });

  it("does not treat sequential briefing titles as duplicates", () => {
    expect(
      titlesNearDuplicate(
        "Technology briefing item 1",
        "Technology briefing item 2"
      )
    ).toBe(false);
  });
});

describe("isSameStory", () => {
  const publishedAt = "2026-08-27T03:00:00.000Z";

  it("collapses GKG reprints that share a named terror-group theme", () => {
    const a = {
      title: "cnycentral.com — TAX_TERROR_GROUP",
      publishedAt,
      content:
        "Themes: TAX_TERROR_GROUP;TAX_TERROR_GROUP_KHALID_SHEIKH_MOHAMMED;TRIAL;TERROR | Persons: mustafa al-hawsawi",
    };
    const b = {
      title: "iheart.com — TAX_FNCACT",
      publishedAt: "2026-08-27T02:45:00.000Z",
      content:
        "Themes: TAX_FNCACT;TAX_TERROR_GROUP;TAX_TERROR_GROUP_KHALID_SHEIKH_MOHAMMED;TRIAL | Persons: joe biden;mustafa al-hawsawi",
    };
    expect(isSameStory(a, b)).toBe(true);
  });

  it("does not collapse generic armed-conflict tags without a shared named entity", () => {
    const iranWar = {
      title: "cfr.org — ARMEDCONFLICT",
      publishedAt,
      content:
        "Themes: ARMEDCONFLICT;EPU_CATS_NATIONAL_SECURITY;CEASEFIRE;SANCTIONS | Persons: joe biden",
    };
    const iranOther = {
      title: "jpost.com — ARMEDCONFLICT",
      publishedAt: "2026-08-26T13:15:00.000Z",
      content:
        "Themes: ARMEDCONFLICT;TAX_ETHNICITY_IRANIAN;SANCTIONS;PROTEST | Persons: joe biden",
    };
    expect(isSameStory(iranWar, iranOther)).toBe(false);
  });

  it("keeps the highest-importance reprint when collapsing a feed", () => {
    const rows = [
      {
        id: "best",
        title: "cnycentral.com — TAX_TERROR_GROUP",
        title_zh: "911主谋哈立德·谢赫·穆罕默德审判日期确定",
        published_at: "2026-08-27T03:00:00.000Z",
        content:
          "Themes: TAX_TERROR_GROUP;TAX_TERROR_GROUP_KHALID_SHEIKH_MOHAMMED;TRIAL",
        keywords: JSON.stringify(["911事件", "审判", "哈立德·谢赫·穆罕默德"]),
        entities: JSON.stringify([
          { name: "哈立德·谢赫·穆罕默德", type: "PERSON" },
        ]),
      },
      {
        id: "dup",
        title: "fox11online.com — TAX_TERROR_GROUP",
        title_zh: "911主谋哈立德·谢赫·穆罕默德审判日期确定",
        published_at: "2026-08-27T02:45:00.000Z",
        content:
          "Themes: TAX_TERROR_GROUP;TAX_TERROR_GROUP_KHALID_SHEIKH_MOHAMMED;TERROR",
        keywords: JSON.stringify(["911", "审判", "哈立德·谢赫·穆罕默德"]),
        entities: JSON.stringify([
          { name: "哈立德·谢赫·穆罕默德", type: "PERSON" },
        ]),
      },
      {
        id: "other",
        title: "cfr.org — ARMEDCONFLICT",
        title_zh: "伊朗战争进入新阶段",
        published_at: "2026-08-27T02:45:00.000Z",
        content: "Themes: ARMEDCONFLICT;CEASEFIRE",
        keywords: JSON.stringify(["伊朗战争", "停火"]),
        entities: JSON.stringify([{ name: "伊朗", type: "COUNTRY" }]),
      },
    ];
    const collapsed = collapseSimilarArticles(rows);
    expect(collapsed.map((row) => row.id)).toEqual(["best", "other"]);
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
