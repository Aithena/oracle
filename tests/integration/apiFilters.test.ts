import { describe, expect, it } from "vitest";
import type { Database } from "../../src/db/Database";
import { handleApiRequest } from "../../src/api/router";
import { loadConfig, type EnvBindings } from "../../src/config";
import { createLogger } from "../../src/utils/logger";
import type { ArticleRow } from "../../src/db/types";

class MemoryDatabase implements Database {
  articles: ArticleRow[] = [];
  sourceState: Array<Record<string, unknown>> = [];

  private filterArticles(sql: string, params: unknown[]): ArticleRow[] {
    let rows = [...this.articles];
    let i = 0;
    if (sql.includes("category = ?")) {
      const category = params[i++];
      rows = rows.filter((a) => a.category === category);
    }
    if (sql.includes("source = ?") && !sql.includes("source_state")) {
      // only article source filter when not pending-only queries
      if (sql.includes("FROM articles")) {
        const source = params[i++];
        rows = rows.filter((a) => a.source === source);
      }
    }
    if (sql.includes("pre_score >= ?")) {
      const min = Number(params[i++]);
      rows = rows.filter((a) => {
        if (a.pre_score != null) return a.pre_score >= min;
        return a.ai_status !== "skipped" && a.ai_status !== "dismissed";
      });
    }
    if (sql.includes("ai_status != ?")) {
      const status = params[i++];
      rows = rows.filter((a) => a.ai_status !== status);
    }
    if (sql.includes("ai_status = ?")) {
      const status = params[i++];
      rows = rows.filter((a) => a.ai_status === status);
    }
    if (sql.includes("importance >= ?")) {
      const min = params[i++] as number;
      rows = rows.filter(
        (a) => a.importance !== null && a.importance >= min
      );
    }
    if (sql.includes("published_at >= ?")) {
      const from = params[i++] as string;
      rows = rows.filter((a) => a.published_at >= from);
    }
    if (sql.includes("published_at <= ?")) {
      const to = params[i++] as string;
      rows = rows.filter((a) => a.published_at <= to);
    }
    if (sql.includes("keywords LIKE ?")) {
      const like = params[i++] as string;
      const needle = like.replace(/%/g, "");
      rows = rows.filter((a) => (a.keywords ?? "").includes(needle));
    }
    if (sql.includes("collected_at >= ?")) {
      const from = params[i++] as string;
      rows = rows.filter((a) => a.collected_at >= from);
    }
    return rows;
  }

  async query<T = unknown>(sql: string, ...params: unknown[]): Promise<T[]> {
    if (sql.includes("json_each")) {
      throw new Error("json_each unsupported in memory db");
    }
    if (sql.includes("GROUP BY category")) {
      const counts = new Map<string, number>();
      for (const a of this.articles) {
        if (!a.category) continue;
        counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
      }
      return [...counts.entries()].map(([category, count]) => ({
        category,
        count,
      })) as T[];
    }
    if (sql.includes("SELECT keywords FROM articles")) {
      return this.articles
        .filter((a) => a.keywords)
        .map((a) => ({ keywords: a.keywords })) as T[];
    }
    if (sql.includes("ai_status = 'pending'")) {
      const limit = Number(params[0] ?? 20);
      return this.articles
        .filter((a) => a.ai_status === "pending")
        .slice(0, limit) as T[];
    }
    if (sql.includes("FROM source_state")) {
      return [...this.sourceState] as T[];
    }
    if (sql.includes("FROM articles")) {
      let rows = this.filterArticles(sql, params);
      if (sql.includes("LIMIT ?")) {
        const limit = Number(params[params.length - 2]);
        const offset = Number(params[params.length - 1]);
        rows = rows.slice(offset, offset + limit);
      }
      return rows as T[];
    }
    return [];
  }

  async queryFirst<T = unknown>(
    sql: string,
    ...params: unknown[]
  ): Promise<T | null> {
    if (sql.includes("COUNT(*)") && sql.includes("ai_status = ?")) {
      const status = params[0];
      return {
        count: this.articles.filter((a) => a.ai_status === status).length,
      } as T;
    }
    if (sql.includes("COUNT(*)")) {
      const rows = this.filterArticles(sql, params);
      return { count: rows.length } as T;
    }
    if (sql.includes("FROM articles WHERE id")) {
      return (this.articles.find((a) => a.id === params[0]) as T) ?? null;
    }
    if (sql.includes("FROM source_state WHERE source_id")) {
      return (
        (this.sourceState.find((s) => s.source_id === params[0]) as T) ?? null
      );
    }
    return null;
  }

  async execute(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
    if (sql.startsWith("INSERT INTO source_state")) {
      this.sourceState.push({
        source_id: params[0],
        last_cursor: params[1],
        last_success_at: params[2],
        last_record_count: params[3],
        last_error: params[4],
        status: params[5],
        updated_at: params[6],
      });
      return { changes: 1 };
    }
    if (sql.startsWith("UPDATE source_state")) {
      const row = this.sourceState.find((s) => s.source_id === params[6]);
      if (!row) return { changes: 0 };
      row.last_cursor = params[0];
      row.last_success_at = params[1];
      row.last_record_count = params[2];
      row.last_error = params[3];
      row.status = params[4];
      row.updated_at = params[5];
      return { changes: 1 };
    }
    return { changes: 0 };
  }

  async batch(): Promise<void> {
    return;
  }
}

function seed(db: MemoryDatabase): void {
  const base = {
    source_document_id: "d",
    language: "en",
    summary: "摘要",
    key_points: JSON.stringify(["a", "b", "c"]),
    entities: JSON.stringify([{ name: "NVIDIA", type: "COMPANY" }]),
    content_hash: "h",
    ai_status: "completed" as const,
    ai_priority: 0,
    ai_attempts: 0,
    ai_max_attempts: 3,
    ai_last_error: null,
    ai_queued_at: null,
    title_zh: null,
    created_at: "2026-08-25T10:00:00.000Z",
    updated_at: "2026-08-25T10:00:00.000Z",
  };
  db.articles.push(
    {
      id: "1",
      source: "gdelt_gkg",
      title: "AI chip news",
      url: "https://example.com/1",
      published_at: "2026-08-25T09:00:00.000Z",
      collected_at: "2026-08-25T10:00:00.000Z",
      keywords: JSON.stringify(["AI", "NVIDIA"]),
      category: "technology",
      importance: 0.8,
      ...base,
    },
    {
      id: "2",
      source: "gdelt_events",
      title: "Bank rate",
      url: "https://example.com/2",
      published_at: "2026-08-24T09:00:00.000Z",
      collected_at: "2026-08-24T10:00:00.000Z",
      keywords: JSON.stringify(["Finance", "Bank"]),
      category: "finance",
      importance: 0.4,
      ...base,
      content_hash: "h2",
    },
    {
      id: "3",
      source: "gdelt_gkg",
      title: "Community bulletin",
      url: "https://example.com/3",
      published_at: "2026-08-25T08:00:00.000Z",
      collected_at: "2026-08-25T10:00:00.000Z",
      keywords: null,
      category: null,
      importance: null,
      ...base,
      ai_status: "skipped",
      content_hash: "h3",
    }
  );
  db.sourceState.push({
    source_id: "gdelt_gkg",
    status: "healthy",
    last_cursor: "20260825120000",
    last_success_at: "2026-08-25T12:00:00.000Z",
    last_record_count: 2,
    last_error: null,
    updated_at: "2026-08-25T12:00:00.000Z",
  });
}

describe("Phase 4 API filters and aggregations", () => {
  const db = new MemoryDatabase();
  seed(db);
  const config = loadConfig({ DB: {} as D1Database } satisfies EnvBindings);
  const logger = createLogger({ test: true });

  it("filters articles by category and importanceMin", async () => {
    const res = await handleApiRequest(
      new Request(
        "http://localhost/api/articles?category=technology&importanceMin=0.6"
      ),
      db,
      config,
      logger
    );
    const body = (await res.json()) as {
      total: number;
      items: Array<{ id: string; category: string | null }>;
    };
    expect(res.status).toBe(200);
    expect(body.total).toBe(1);
    expect(body.items[0]?.id).toBe("1");
    expect(body.items[0]?.category).toBe("technology");
  });

  it("filters articles by keyword", async () => {
    const res = await handleApiRequest(
      new Request("http://localhost/api/articles?keyword=NVIDIA"),
      db,
      config,
      logger
    );
    const body = (await res.json()) as { total: number };
    expect(body.total).toBe(1);
  });

  it("returns category aggregation", async () => {
    const res = await handleApiRequest(
      new Request("http://localhost/api/categories"),
      db,
      config,
      logger
    );
    const body = (await res.json()) as {
      items: Array<{ category: string; count: number }>;
    };
    expect(body.items.length).toBeGreaterThanOrEqual(2);
  });

  it("returns keyword aggregation via fallback", async () => {
    const res = await handleApiRequest(
      new Request("http://localhost/api/keywords"),
      db,
      config,
      logger
    );
    const body = (await res.json()) as {
      items: Array<{ keyword: string; count: number }>;
    };
    expect(body.items.some((i) => i.keyword === "AI")).toBe(true);
  });

  it("returns enriched stats", async () => {
    const res = await handleApiRequest(
      new Request("http://localhost/api/stats"),
      db,
      config,
      logger
    );
    const body = (await res.json()) as {
      articleCount: number;
      highImportanceCount: number;
      sourceCount: number;
      healthySourceCount: number;
    };
    expect(body.articleCount).toBe(3);
    expect(body.highImportanceCount).toBe(2);
    expect(body.sourceCount).toBe(1);
    expect(body.healthySourceCount).toBe(1);
  });
});
