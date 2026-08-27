import { describe, expect, it } from "vitest";
import { buildArticleFilterSql, toArticleApiView } from "../../src/db/articleQuery";
import type { ArticleRow } from "../../src/db/types";

describe("buildArticleFilterSql", () => {
  it("builds empty where when no filters", () => {
    const parts = buildArticleFilterSql({});
    expect(parts.whereSql).toBe("");
    expect(parts.params).toEqual([]);
  });

  it("combines filters with AND and parameterized values", () => {
    const parts = buildArticleFilterSql({
      category: "technology",
      importanceMin: 0.6,
      keyword: "AI",
      source: "gdelt_gkg",
      from: "2026-08-01T00:00:00.000Z",
      to: "2026-08-25T23:59:59.000Z",
    });
    expect(parts.whereSql).toContain("category = ?");
    expect(parts.whereSql).toContain("importance >= ?");
    expect(parts.whereSql).toContain("keywords LIKE ?");
    expect(parts.whereSql).toContain("source = ?");
    expect(parts.whereSql).toContain("published_at >= ?");
    expect(parts.whereSql).toContain("published_at <= ?");
    expect(parts.params).toEqual([
      "technology",
      "gdelt_gkg",
      0.6,
      "2026-08-01T00:00:00.000Z",
      "2026-08-25T23:59:59.000Z",
      "%\"AI\"%",
    ]);
  });

  it("filters summarized vs unsummarized articles", () => {
    const summarized = buildArticleFilterSql({ aiSummary: "summarized" });
    expect(summarized.whereSql).toContain("ai_status = ?");
    expect(summarized.params).toEqual(["completed"]);

    const unsummarized = buildArticleFilterSql({ aiSummary: "unsummarized" });
    expect(unsummarized.whereSql).toContain("ai_status != ?");
    expect(unsummarized.params).toEqual(["completed"]);
  });

  it("counts high-value as pre-score ≥ 80, not merely unskipped", () => {
    const parts = buildArticleFilterSql({ excludeSkipped: true });
    expect(parts.whereSql).toContain("pre_score >= ?");
    expect(parts.whereSql).toContain("dismissed");
    expect(parts.params).toEqual([80]);
  });
});

describe("toArticleApiView", () => {
  it("parses JSON text fields", () => {
    const row: ArticleRow = {
      id: "1",
      source: "gdelt_gkg",
      source_document_id: "d1",
      title: "Hello",
      url: "https://example.com",
      published_at: "2026-08-25T12:00:00.000Z",
      collected_at: "2026-08-25T12:01:00.000Z",
      language: "en",
      summary: "摘要",
      key_points: JSON.stringify(["a", "b", "c"]),
      keywords: JSON.stringify(["AI", "NVIDIA"]),
      entities: JSON.stringify([{ name: "NVIDIA", type: "COMPANY" }]),
      category: "technology",
      importance: 0.8,
      content_hash: "abc",
      ai_status: "completed",
      ai_priority: 0,
      ai_attempts: 0,
      ai_max_attempts: 3,
      ai_last_error: null,
      ai_queued_at: null,
      title_zh: null,
      created_at: "2026-08-25T12:01:00.000Z",
      updated_at: "2026-08-25T12:02:00.000Z",
    };
    const view = toArticleApiView(row);
    expect(view.keyPoints).toEqual(["a", "b", "c"]);
    expect(view.keywords).toEqual(["AI", "NVIDIA"]);
    expect(view.category).toBe("technology");
  });
});
