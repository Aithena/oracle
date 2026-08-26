import { describe, expect, it } from "vitest";
import type { Database } from "../../src/db/Database";
import { listQueueArticles } from "../../src/db/articles";

class SqlCaptureDatabase implements Database {
  lastSql = "";

  async query<T = unknown>(sql: string): Promise<T[]> {
    this.lastSql = sql;
    return [];
  }

  async queryFirst<T = unknown>(): Promise<T | null> {
    return null;
  }

  async execute(): Promise<{ changes: number }> {
    return { changes: 0 };
  }

  async batch(): Promise<void> {
    return;
  }
}

describe("queue sort", () => {
  it("orders pending queue by priority by default", async () => {
    const db = new SqlCaptureDatabase();
    await listQueueArticles(db, { status: "pending" });
    expect(db.lastSql).toContain("ORDER BY ai_priority DESC, collected_at ASC");
  });

  it("orders pending queue by score when requested", async () => {
    const db = new SqlCaptureDatabase();
    await listQueueArticles(db, { status: "pending", sort: "score" });
    expect(db.lastSql).toContain("ORDER BY pre_score DESC NULLS LAST, collected_at DESC");
  });

  it("orders pending queue by time when requested", async () => {
    const db = new SqlCaptureDatabase();
    await listQueueArticles(db, { status: "pending", sort: "time" });
    expect(db.lastSql).toContain("ORDER BY collected_at DESC");
  });

  it("keeps status grouping before score sort on all view", async () => {
    const db = new SqlCaptureDatabase();
    await listQueueArticles(db, { status: "all", sort: "score" });
    expect(db.lastSql).toContain("CASE ai_status");
    expect(db.lastSql).toContain("pre_score DESC NULLS LAST");
  });
});
