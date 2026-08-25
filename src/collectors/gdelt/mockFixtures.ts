import type { RawDocument } from "../base/DataSourceAdapter";

export type GdeltFixtureName =
  | "normal"
  | "empty"
  | "duplicate"
  | "invalid"
  | "large";

const FIXTURES: Record<GdeltFixtureName, RawDocument[]> = {
  empty: [],
  invalid: [
    {
      source: "gdelt_gkg",
      sourceId: "bad-1",
      title: "Missing URL",
    },
    {
      source: "gdelt_gkg",
      sourceId: "bad-2",
      url: "not-a-url",
      title: "Bad URL",
    },
  ],
  normal: [
    {
      source: "gdelt_gkg",
      sourceId: "20260825120000-N001",
      title: "NVIDIA announces AI investment",
      url: "https://example.com/news/nvidia-ai-investment",
      publishedAt: "20260825114500",
      language: "en",
      rawPayload: {
        sourceName: "Example News",
        themes: "TECHNOLOGY;ECONOMY",
        content: "technology economy semiconductor investment",
      },
    },
    {
      source: "gdelt_gkg",
      sourceId: "20260825120000-N002",
      title: "Central bank signals rate decision",
      url: "https://example.com/news/central-bank-rates",
      publishedAt: "20260825113000",
      language: "en",
      rawPayload: {
        sourceName: "Finance Wire",
        themes: "ECONOMY;FINANCE",
        content: "finance economy monetary policy",
      },
    },
    {
      source: "gdelt_gkg",
      sourceId: "20260825120000-N003",
      title: "Celebrity gossip entertainment news",
      url: "https://example.com/news/celeb-gossip",
      publishedAt: "20260825110000",
      language: "en",
      rawPayload: {
        sourceName: "Tabloid",
        themes: "ENTERTAINMENT",
        content: "entertainment celebrity movie gossip",
      },
    },
    {
      source: "gdelt_events",
      sourceId: "1500000001",
      title: "USA / CHN (CAMEO 193)",
      url: "https://example.com/events/usa-chn-talks",
      publishedAt: "20260825120000",
      language: "en",
      rawPayload: {
        actor1: "USA",
        actor2: "CHN",
        eventCode: "193",
        goldstein: "-10.0",
        content: "USA / CHN | CAMEO:193 geopolitics military",
      },
    },
  ],
  duplicate: [
    {
      source: "gdelt_gkg",
      sourceId: "dup-1",
      title: "NVIDIA announces AI investment",
      url: "https://example.com/news/nvidia-ai-investment",
      publishedAt: "20260825114500",
      language: "en",
      rawPayload: { content: "technology" },
    },
    {
      source: "gdelt_gkg",
      sourceId: "dup-2",
      title: "NVIDIA announces new AI investment",
      url: "https://example.com/news/nvidia-ai-investment-2",
      publishedAt: "20260825114600",
      language: "en",
      rawPayload: { content: "technology" },
    },
    {
      source: "gdelt_gkg",
      sourceId: "dup-3",
      title: "Same hash body",
      url: "https://example.com/news/same-hash-a",
      publishedAt: "20260825114700",
      language: "en",
      rawPayload: { content: "identical-body" },
    },
    {
      source: "gdelt_gkg",
      sourceId: "dup-4",
      title: "Same hash body",
      url: "https://example.com/news/same-hash-b",
      publishedAt: "20260825114800",
      language: "en",
      rawPayload: { content: "identical-body" },
    },
  ],
  large: Array.from({ length: 50 }, (_, i) => ({
    source: "gdelt_gkg",
    sourceId: `large-${i + 1}`,
    title: `Technology briefing item ${i + 1}`,
    url: `https://example.com/news/large-${i + 1}`,
    publishedAt: "20260825120000",
    language: "en",
    rawPayload: {
      themes: "TECHNOLOGY",
      content: `technology update ${i + 1}`,
    },
  })),
};

export function loadGdeltFixture(
  name: GdeltFixtureName,
  sourceId?: string
): RawDocument[] {
  const all = FIXTURES[name] ?? FIXTURES.normal;
  if (!sourceId) return all.map((r) => ({ ...r }));
  return all
    .filter((r) => r.source === sourceId)
    .map((r) => ({ ...r }));
}
