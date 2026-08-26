import { describe, expect, it } from "vitest";
import type { Database } from "../../src/db/Database";
import type { ArticleRow } from "../../src/db/types";
import { loadConfig, type EnvBindings } from "../../src/config";
import { createLogger } from "../../src/utils/logger";
import { runAiProcess } from "../../src/processors/ai/processAiQueue";
import type { AIProvider } from "../../src/ai/AIProvider";
import type { AIDocumentInput, AISummarizeOutcome } from "../../src/ai/types";
import { MockAIProvider } from "../../src/ai/MockAIProvider";

type Row = ArticleRow;

class MemoryDatabase implements Database {
  articles: Row[] = [];
  aiCalls: Array<Record<string, unknown>> = [];

  async query<T = unknown>(sql: string, ...params: unknown[]): Promise<T[]> {
    if (sql.includes("ai_status = 'pending'")) {
      const limit = Number(params[0] ?? 20);
      return this.articles
        .filter((a) => a.ai_status === "pending")
        .sort(
          (a, b) =>
            b.ai_priority - a.ai_priority ||
            a.collected_at.localeCompare(b.collected_at)
        )
        .slice(0, limit) as T[];
    }
    return [];
  }

  async queryFirst<T = unknown>(
    sql: string,
    ...params: unknown[]
  ): Promise<T | null> {
    if (sql.includes("COUNT(*)") && sql.includes("ai_status")) {
      const status = params[0];
      return {
        count: this.articles.filter((a) => a.ai_status === status).length,
      } as T;
    }
    if (sql.includes("COUNT(*)")) {
      return { count: this.articles.length } as T;
    }
    return null;
  }

  async execute(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
    if (sql.includes("ai_status = 'skipped'")) {
      const id = params[1] as string;
      const row = this.articles.find((a) => a.id === id);
      if (!row) return { changes: 0 };
      if (!["pending", "failed", "processing"].includes(String(row.ai_status))) {
        return { changes: 0 };
      }
      row.ai_status = "skipped";
      row.ai_last_error = null;
      row.updated_at = params[0] as string;
      return { changes: 1 };
    }

    if (sql.includes("SET ai_status = 'processing'")) {
      const id = params[1] as string;
      const row = this.articles.find(
        (a) => a.id === id && a.ai_status === "pending"
      );
      if (!row) return { changes: 0 };
      row.ai_status = "processing";
      row.updated_at = params[0] as string;
      return { changes: 1 };
    }

    if (sql.includes("ai_status = 'completed'")) {
      const id = params[8] as string;
      const row = this.articles.find((a) => a.id === id);
      if (!row) return { changes: 0 };
      row.title_zh = params[0] as string;
      row.summary = params[1] as string;
      row.key_points = params[2] as string;
      row.keywords = params[3] as string;
      row.entities = params[4] as string;
      row.category = params[5] as string;
      row.importance = params[6] as number;
      row.ai_status = "completed";
      row.ai_last_error = null;
      row.updated_at = params[7] as string;
      return { changes: 1 };
    }

    if (sql.includes("ai_attempts = ?") && sql.includes("ai_last_error")) {
      const row = this.articles.find((a) => a.id === params[4]);
      if (!row) return { changes: 0 };
      row.ai_status = params[0] as ArticleRow["ai_status"];
      row.ai_attempts = params[1] as number;
      row.ai_last_error = params[2] as string;
      row.updated_at = params[3] as string;
      return { changes: 1 };
    }

    if (sql.startsWith("INSERT INTO ai_calls")) {
      this.aiCalls.push({
        id: params[0],
        articleId: params[1],
        status: params[5],
        totalTokens: params[11],
        messagesJson: params[12],
      });
      return { changes: 1 };
    }

    return { changes: 0 };
  }

  async batch(): Promise<void> {
    return;
  }
}

function seedPending(db: MemoryDatabase, n: number): void {
  for (let i = 0; i < n; i++) {
    db.articles.push({
      id: `art-${i}`,
      source: "gdelt_gkg",
      source_document_id: `doc-${i}`,
      title: `NVIDIA technology AI news ${i}`,
      url: `https://example.com/${i}`,
      published_at: "2026-08-25T12:00:00.000Z",
      collected_at: `2026-08-25T12:00:0${i}.000Z`,
      language: "en",
      summary: null,
      key_points: null,
      keywords: null,
      entities: null,
      category: null,
      importance: null,
      content_hash: `hash-${i}`,
      content: "Themes: TECHNOLOGY | Persons: NVIDIA",
      ai_status: "pending",
      ai_priority: i === 0 ? 10 : 0,
      ai_attempts: 0,
      ai_max_attempts: 3,
      ai_last_error: null,
      ai_queued_at: "2026-08-25T12:00:00.000Z",
      title_zh: null,
      created_at: "2026-08-25T12:00:00.000Z",
      updated_at: "2026-08-25T12:00:00.000Z",
    });
  }
}

describe("runAiProcess", () => {
  it("processes pending articles with mock provider", async () => {
    const db = new MemoryDatabase();
    seedPending(db, 3);
    const config = loadConfig({
      DB: {} as D1Database,
      AI_PROVIDER: "mock",
    } satisfies EnvBindings);
    const logger = createLogger({ test: true });

    const stats = await runAiProcess(db, config, logger, {
      batchSize: 10,
    });

    expect(stats.status).toBe("ok");
    expect(stats.claimed).toBe(3);
    expect(stats.completed).toBe(3);
    expect(stats.failed).toBe(0);
    expect(db.articles.every((a) => a.ai_status === "completed")).toBe(true);
    expect(db.articles[0]?.summary).toContain("模拟");
    expect(db.aiCalls).toHaveLength(3);
    expect(db.aiCalls[0]?.status).toBe("ok");
    expect(String(db.aiCalls[0]?.messagesJson)).toContain("system");
  });

  it("requeues then fails after max attempts", async () => {
    const db = new MemoryDatabase();
    seedPending(db, 1);
    db.articles[0]!.ai_max_attempts = 3;
    const config = loadConfig({
      DB: {} as D1Database,
      AI_PROVIDER: "mock",
    } satisfies EnvBindings);
    const logger = createLogger({ test: true });

    const failing: AIProvider = {
      name: "fail",
      async summarize(_doc: AIDocumentInput): Promise<AISummarizeOutcome> {
        throw new Error("boom");
      },
    };

    const first = await runAiProcess(db, config, logger, { provider: failing });
    expect(first.requeued).toBe(1);
    expect(db.articles[0]?.ai_status).toBe("pending");
    expect(db.articles[0]?.ai_attempts).toBe(1);
    expect(db.aiCalls[0]?.status).toBe("error");

    await runAiProcess(db, config, logger, { provider: failing });
    expect(db.articles[0]?.ai_attempts).toBe(2);

    const third = await runAiProcess(db, config, logger, { provider: failing });
    expect(third.failed).toBe(1);
    expect(db.articles[0]?.ai_status).toBe("failed");
    expect(db.articles[0]?.ai_attempts).toBe(3);
  });

  it("returns empty stats when no pending", async () => {
    const db = new MemoryDatabase();
    const config = loadConfig({
      DB: {} as D1Database,
    } satisfies EnvBindings);
    const stats = await runAiProcess(db, config, createLogger({ test: true }), {
      provider: new MockAIProvider(),
    });
    expect(stats.claimed).toBe(0);
    expect(stats.completed).toBe(0);
  });

  it("skips pending items that are not high value", async () => {
    const db = new MemoryDatabase();
    seedPending(db, 1);
    db.articles[0]!.title = "Celebrity gossip entertainment news";
    db.articles[0]!.ai_priority = 0;
    const config = loadConfig({
      DB: {} as D1Database,
      AI_PROVIDER: "mock",
    } satisfies EnvBindings);
    const stats = await runAiProcess(db, config, createLogger({ test: true }));
    expect(stats.claimed).toBe(0);
    expect(stats.skipped).toBe(1);
    expect(db.articles[0]?.ai_status).toBe("skipped");
  });

  it("processes high-priority GKG titles that would fail title-only scoring", async () => {
    const db = new MemoryDatabase();
    seedPending(db, 1);
    db.articles[0]!.title = "theeagleonline.com.ng — LEADER";
    db.articles[0]!.ai_priority = 10;
    const config = loadConfig({
      DB: {} as D1Database,
      AI_PROVIDER: "mock",
    } satisfies EnvBindings);
    const stats = await runAiProcess(db, config, createLogger({ test: true }));
    expect(stats.claimed).toBe(1);
    expect(stats.completed).toBe(1);
    expect(stats.skipped).toBe(0);
    expect(db.articles[0]?.ai_status).toBe("completed");
  });
});
