import { describe, expect, it } from "vitest";
import type { Database } from "../../src/db/Database";
import type { ArticleAiStatus, ArticleRow } from "../../src/db/types";
import {
  countQueueArticles,
  dismissArticleAi,
  dismissQueueByStatus,
  listQueueArticles,
} from "../../src/db/articles";

class MemoryDatabase implements Database {
  articles: ArticleRow[] = [];

  async query<T = unknown>(sql: string, ...params: unknown[]): Promise<T[]> {
    if (sql.includes("ai_status IN ('pending', 'processing', 'failed', 'skipped')")) {
      const limit = Number(params[0] ?? 30);
      const offset = Number(params[1] ?? 0);
      return this.articles
        .filter((row) =>
          ["pending", "processing", "failed", "skipped"].includes(row.ai_status)
        )
        .slice(offset, offset + limit) as T[];
    }
    if (sql.includes("ai_status = ?")) {
      const status = params[0];
      const limit = Number(params[1] ?? 30);
      const offset = Number(params[2] ?? 0);
      return this.articles
        .filter((row) => row.ai_status === status)
        .slice(offset, offset + limit) as T[];
    }
    return [];
  }

  async queryFirst<T = unknown>(
    sql: string,
    ...params: unknown[]
  ): Promise<T | null> {
    if (sql.includes("COUNT(*)") && sql.includes("ai_status IN")) {
      return {
        count: this.articles.filter((row) =>
          ["pending", "processing", "failed", "skipped"].includes(row.ai_status)
        ).length,
      } as T;
    }
    if (sql.includes("COUNT(*)") && sql.includes("ai_status = ?")) {
      return {
        count: this.articles.filter((row) => row.ai_status === params[0]).length,
      } as T;
    }
    return null;
  }

  async execute(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
    if (sql.includes("ai_status = 'dismissed'") && sql.includes("WHERE id = ?")) {
      const id = params[1] as string;
      const row = this.articles.find((item) => item.id === id);
      if (!row) return { changes: 0 };
      if (!["pending", "processing", "failed", "skipped"].includes(row.ai_status)) {
        return { changes: 0 };
      }
      row.ai_status = "dismissed";
      row.updated_at = params[0] as string;
      return { changes: 1 };
    }
    if (sql.includes("ai_status = 'dismissed'") && sql.includes("WHERE ai_status = ?")) {
      const status = params[1] as ArticleAiStatus;
      let changes = 0;
      for (const row of this.articles) {
        if (row.ai_status === status) {
          row.ai_status = "dismissed";
          row.updated_at = params[0] as string;
          changes += 1;
        }
      }
      return { changes };
    }
    return { changes: 0 };
  }

  async batch(): Promise<void> {
    return;
  }
}

function row(
  id: string,
  status: ArticleAiStatus
): ArticleRow {
  return {
    id,
    source: "gdelt_gkg",
    source_document_id: id,
    title: id,
    url: `https://example.com/${id}`,
    published_at: "2026-08-25T12:00:00.000Z",
    collected_at: "2026-08-25T12:00:00.000Z",
    language: "en",
    summary: null,
    key_points: null,
    keywords: null,
    entities: null,
    category: null,
    importance: null,
    content_hash: id,
    ai_status: status,
    ai_priority: 0,
    ai_attempts: 0,
    ai_max_attempts: 3,
    ai_last_error: null,
    ai_queued_at: null,
    title_zh: null,
    created_at: "2026-08-25T12:00:00.000Z",
    updated_at: "2026-08-25T12:00:00.000Z",
  };
}

describe("queue dismiss", () => {
  it("removes a failed item from the queue without deleting it", async () => {
    const db = new MemoryDatabase();
    db.articles = [row("a", "failed"), row("b", "pending")];
    const ok = await dismissArticleAi(db, "a");
    expect(ok).toBe(true);
    expect(db.articles[0]?.ai_status).toBe("dismissed");
    const listed = await listQueueArticles(db, { status: "all" });
    expect(listed.map((item) => item.id)).toEqual(["b"]);
    expect(await countQueueArticles(db, "all")).toBe(1);
  });

  it("clears all skipped items from the queue", async () => {
    const db = new MemoryDatabase();
    db.articles = [
      row("s1", "skipped"),
      row("s2", "skipped"),
      row("f1", "failed"),
    ];
    const changed = await dismissQueueByStatus(db, "skipped");
    expect(changed).toBe(2);
    expect(await countQueueArticles(db, "skipped")).toBe(0);
    expect(await countQueueArticles(db, "failed")).toBe(1);
    expect(db.articles.filter((item) => item.ai_status === "dismissed")).toHaveLength(2);
  });

  it("does not dismiss completed articles", async () => {
    const db = new MemoryDatabase();
    db.articles = [row("c1", "completed")];
    const ok = await dismissArticleAi(db, "c1");
    expect(ok).toBe(false);
    expect(db.articles[0]?.ai_status).toBe("completed");
  });
});
