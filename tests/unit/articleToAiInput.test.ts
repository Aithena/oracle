import { describe, expect, it } from "vitest";
import { articleToAiInput } from "../../src/ai/articleToAiInput";
import type { ArticleRow } from "../../src/db/types";

function sampleArticle(overrides: Partial<ArticleRow> = {}): ArticleRow {
  return {
    id: "art-1",
    source: "gdelt_gkg",
    source_document_id: "gkg-1",
    title: "mynews4.com — CRISISLEX_CRISISLEXREC",
    url: "https://mynews4.com/news/entertainment/dolly-parton",
    published_at: "2026-08-26T02:45:00.000Z",
    collected_at: "2026-08-26T03:00:00.000Z",
    language: "und",
    summary: null,
    key_points: null,
    keywords: null,
    entities: null,
    category: null,
    importance: null,
    content:
      "Themes: CRISISLEX_CRISISLEXREC;ENTERTAINMENT | Persons: DOLLY PARTON",
    content_hash: "abc",
    ai_status: "pending",
    ai_priority: 10,
    ai_attempts: 0,
    ai_max_attempts: 3,
    ai_last_error: null,
    ai_queued_at: "2026-08-26T03:00:00.000Z",
    title_zh: null,
    created_at: "2026-08-26T03:00:00.000Z",
    updated_at: "2026-08-26T03:00:00.000Z",
    ...overrides,
  };
}

describe("articleToAiInput", () => {
  it("passes stored GDELT content to AI", () => {
    const input = articleToAiInput(sampleArticle());
    expect(input.content).toContain("Themes:");
    expect(input.content).toContain("DOLLY PARTON");
  });

  it("falls back to title and URL when content missing", () => {
    const input = articleToAiInput(sampleArticle({ content: null }));
    expect(input.content).toContain("Themes: CRISISLEX_CRISISLEXREC");
    expect(input.content).toContain("URL context:");
  });

  it("falls back for resignation-style title", () => {
    const input = articleToAiInput(
      sampleArticle({
        content: null,
        title: "newsandstar.co.uk — RESIGNATION",
        url: "https://www.newsandstar.co.uk/news/national/26495544.inquest-death-professor-jason-arday-opened/",
      })
    );
    expect(input.content).toContain("Themes: RESIGNATION");
    expect(input.content).toContain("URL context:");
    expect(input.content).toContain("jason arday");
  });
});
