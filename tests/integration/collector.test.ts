import { describe, expect, it } from "vitest";
import type { Database } from "../../src/db/Database";
import { loadConfig, type EnvBindings } from "../../src/config";
import { createLogger } from "../../src/utils/logger";
import { runCollector } from "../../src/collectors/runCollector";
import { countArticles } from "../../src/db/articles";
import { getSourceState } from "../../src/db/sourceState";

type Row = Record<string, unknown>;

class MemoryDatabase implements Database {
  articles: Row[] = [];
  sourceState: Row[] = [];
  collectorRuns: Row[] = [];

  async query<T = unknown>(sql: string, ...params: unknown[]): Promise<T[]> {
    if (sql.includes("FROM collector_runs")) {
      let rows = [...this.collectorRuns];
      if (sql.includes("status = 'running'")) {
        rows = rows.filter((row) => row.status === "running");
      } else if (sql.includes("status != 'running'")) {
        rows = rows.filter((row) => row.status !== "running");
      }
      return rows as T[];
    }
    if (sql.includes("FROM articles") && (sql.includes("SELECT title") || sql.includes("title_zh"))) {
      const from = params[0];
      const limit = Number(params[1] ?? 150);
      return this.articles
        .filter((a) => !from || String(a.published_at ?? "") >= String(from))
        .slice(0, Number.isFinite(limit) ? limit : 150)
        .map((a) => ({
          title: a.title,
          title_zh: a.title_zh ?? null,
          content: a.content ?? null,
          published_at: a.published_at,
          keywords: a.keywords ?? null,
          entities: a.entities ?? null,
        })) as T[];
    }
    if (sql.includes("FROM articles") && sql.includes("ORDER BY")) {
      return [...this.articles] as T[];
    }
    if (sql.includes("FROM source_state")) {
      return [...this.sourceState] as T[];
    }
    return [];
  }

  async queryFirst<T = unknown>(
    sql: string,
    ...params: unknown[]
  ): Promise<T | null> {
    if (sql.includes("COUNT(*)") && sql.includes("collector_runs")) {
      return { count: this.collectorRuns.length } as T;
    }
    if (sql.includes("COUNT(*)")) {
      return { count: this.articles.length } as T;
    }
    if (sql.includes("FROM articles WHERE url")) {
      return (this.articles.find((a) => a.url === params[0]) as T) ?? null;
    }
    if (sql.includes("FROM articles WHERE content_hash")) {
      return (
        (this.articles.find((a) => a.content_hash === params[0]) as T) ?? null
      );
    }
    if (sql.includes("FROM source_state WHERE source_id")) {
      return (
        (this.sourceState.find((s) => s.source_id === params[0]) as T) ?? null
      );
    }
    if (sql.includes("FROM collector_runs") && sql.includes("status != 'running'")) {
      const rows = this.collectorRuns.filter((row) => row.status !== "running");
      return (rows[rows.length - 1] as T) ?? null;
    }
    return null;
  }

  async execute(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
    if (sql.startsWith("INSERT OR IGNORE INTO articles")) {
      const url = params[4];
      if (this.articles.some((a) => a.url === url)) {
        return { changes: 0 };
      }
      this.articles.push({
        id: params[0],
        source: params[1],
        source_document_id: params[2],
        title: params[3],
        url: params[4],
        published_at: params[5],
        collected_at: params[6],
        language: params[7],
        content: params[8],
        content_hash: params[9],
        ai_status: params[10],
        ai_priority: params[11],
        ai_queued_at: params[12],
        created_at: params[13],
        updated_at: params[14],
        pre_score: params[15],
        filter_reason: params[16],
      });
      return { changes: 1 };
    }

    if (sql.startsWith("INSERT INTO collector_runs")) {
      this.collectorRuns.push({
        id: params[0],
        source_id: params[1],
        started_at: params[2],
        finished_at: params[3],
        fetched: params[4],
        normalized: params[5],
        duplicates: params[6],
        filtered: params[7],
        saved: params[8],
        ai_pending: params[9],
        errors: params[10],
        duration_ms: params[11],
        cursor_before: params[12],
        cursor_after: params[13],
        status: params[14],
        error_message: params[15],
      });
      return { changes: 1 };
    }

    if (sql.startsWith("UPDATE collector_runs SET") && sql.includes("WHERE id = ?")) {
      const row = this.collectorRuns.find((item) => item.id === params[13]);
      if (!row) return { changes: 0 };
      row.finished_at = params[0];
      row.fetched = params[1];
      row.normalized = params[2];
      row.duplicates = params[3];
      row.filtered = params[4];
      row.saved = params[5];
      row.ai_pending = params[6];
      row.errors = params[7];
      row.duration_ms = params[8];
      row.cursor_before = params[9];
      row.cursor_after = params[10];
      row.status = params[11];
      row.error_message = params[12];
      return { changes: 1 };
    }

    if (
      sql.startsWith("UPDATE collector_runs SET") &&
      sql.includes("stale running collector")
    ) {
      return { changes: 0 };
    }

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
      const sourceId = params[6];
      const row = this.sourceState.find((s) => s.source_id === sourceId);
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

describe("runCollector mock mode", () => {
  it("saves normal fixture records and advances cursor", async () => {
    const db = new MemoryDatabase();
    const config = loadConfig({
      DB: {} as D1Database,
      GDELT_MODE: "mock",
    } satisfies EnvBindings);
    const logger = createLogger({ test: true });

    const stats = await runCollector(db, config, logger, {
      sourceId: "gdelt_gkg",
      fixture: "normal",
    });

    expect(stats.status).toBe("ok");
    expect(stats.fetched).toBeGreaterThan(0);
    expect(stats.saved).toBeGreaterThan(0);
    expect(stats.aiPending).toBeLessThan(stats.saved);
    expect(stats.aiPending).toBeGreaterThan(0);
    expect(db.articles.some((a) => a.ai_status === "skipped")).toBe(true);
    expect(db.articles.some((a) => a.ai_status === "pending")).toBe(true);
    expect(db.articles.some((a) => a.content?.includes("Themes:"))).toBe(true);
    expect(db.collectorRuns).toHaveLength(1);
    expect(db.collectorRuns[0]?.status).toBe("ok");
    expect(await countArticles(db)).toBe(stats.saved);

    const state = await getSourceState(db, "gdelt_gkg");
    expect(state?.status).toBe("healthy");
    expect(state?.last_cursor).toBeTruthy();
  });

  it("dedups duplicate fixture", async () => {
    const db = new MemoryDatabase();
    const config = loadConfig({
      DB: {} as D1Database,
      GDELT_MODE: "mock",
    } satisfies EnvBindings);
    const logger = createLogger({ test: true });

    const stats = await runCollector(db, config, logger, {
      sourceId: "gdelt_gkg",
      fixture: "duplicate",
    });

    expect(stats.status).toBe("ok");
    expect(stats.duplicates).toBeGreaterThan(0);
    expect(stats.saved).toBeLessThan(stats.fetched);
  });

  it("filters invalid fixture to zero saves", async () => {
    const db = new MemoryDatabase();
    const config = loadConfig({
      DB: {} as D1Database,
      GDELT_MODE: "mock",
    } satisfies EnvBindings);
    const logger = createLogger({ test: true });

    const stats = await runCollector(db, config, logger, {
      sourceId: "gdelt_gkg",
      fixture: "invalid",
    });

    expect(stats.status).toBe("ok");
    expect(stats.saved).toBe(0);
    expect(stats.filtered + stats.duplicates).toBeGreaterThan(0);
  });

  it("caps AI enqueue at Top-K by pre-score", async () => {
    const db = new MemoryDatabase();
    const config = loadConfig({
      DB: {} as D1Database,
      GDELT_MODE: "mock",
      MAX_AI_ENQUEUE_PER_RUN: "20",
    } satisfies EnvBindings);
    const logger = createLogger({ test: true });

    const stats = await runCollector(db, config, logger, {
      sourceId: "gdelt_gkg",
      fixture: "queueCap",
      enqueueBudget: 3,
    });

    expect(stats.status).toBe("ok");
    expect(stats.saved).toBe(8);
    expect(stats.aiCandidates).toBe(8);
    expect(stats.aiPending).toBe(3);
    expect(stats.aiCapDropped).toBe(5);
    expect(db.articles.filter((a) => a.ai_status === "pending")).toHaveLength(3);
    expect(db.articles.filter((a) => a.filter_reason === "ai_cap")).toHaveLength(5);
  });
});
