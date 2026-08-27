import { describe, expect, it } from "vitest";
import type { Database } from "../../src/db/Database";
import { handleApiRequest } from "../../src/api/router";
import { loadConfig, type EnvBindings } from "../../src/config";
import { createLogger } from "../../src/utils/logger";

type Row = Record<string, unknown>;

class MemoryDatabase implements Database {
  articles: Row[] = [];
  sourceState: Row[] = [];
  collectorRuns: Row[] = [];
  aiCalls: Row[] = [];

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
    if (sql.includes("FROM ai_calls")) {
      return [...this.aiCalls] as T[];
    }
    if (sql.includes("ai_status = 'pending'")) {
      const limit = Number(params[0] ?? 20);
      return this.articles
        .filter((a) => a.ai_status === "pending")
        .slice(0, limit) as T[];
    }
    if (sql.includes("FROM articles") && sql.includes("title_zh")) {
      return this.articles.map((a) => ({
        title: a.title,
        title_zh: a.title_zh ?? null,
        content: a.content ?? null,
        published_at: a.published_at,
        keywords: a.keywords ?? null,
        entities: a.entities ?? null,
      })) as T[];
    }
    if (sql.includes("FROM articles") && sql.includes("SELECT title")) {
      return this.articles
        .filter((a) => a.source === params[0])
        .map((a) => ({ title: a.title })) as T[];
    }
    if (sql.includes("FROM articles")) {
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
    if (sql.includes("FROM ai_calls")) {
      return {
        count: this.aiCalls.length,
        total: this.aiCalls.length,
        ok_count: this.aiCalls.filter((row) => row.status === "ok").length,
        error_count: this.aiCalls.filter((row) => row.status === "error").length,
        prompt_tokens: 0,
        completion_tokens: 0,
        total_tokens: 0,
      } as T;
    }
    if (sql.includes("COUNT(*)") && sql.includes("ai_status")) {
      const status = params[0];
      return {
        count: this.articles.filter((a) => a.ai_status === status).length,
      } as T;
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
    if (sql.includes("FROM articles WHERE id")) {
      return (this.articles.find((a) => a.id === params[0]) as T) ?? null;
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
    if (sql.includes("FROM collector_runs") && sql.includes("status = 'running'")) {
      return (
        (this.collectorRuns.find((row) => row.status === "running") as T) ??
        null
      );
    }
    return null;
  }

  async execute(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
    if (sql.startsWith("INSERT OR IGNORE INTO articles")) {
      const url = params[4];
      if (this.articles.some((a) => a.url === url)) return { changes: 0 };
      this.articles.push({
        id: params[0],
        source: params[1],
        title: params[3],
        url,
        content_hash: params[8],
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
        saved: params[8],
        ai_pending: params[9],
        status: params[14],
        error_message: params[15],
      });
      return { changes: 1 };
    }
    if (sql.startsWith("INSERT INTO ai_calls")) {
      this.aiCalls.push({
        id: params[0],
        article_id: params[1],
        article_title: params[2],
        provider: params[3],
        model: params[4],
        status: params[5],
        started_at: params[6],
        finished_at: params[7],
        duration_ms: params[8],
        prompt_tokens: params[9],
        completion_tokens: params[10],
        total_tokens: params[11],
        messages_json: params[12],
        response_text: params[13],
        error_message: params[14],
        process_run_id: params[15],
        http_status: params[16],
        finish_reason: params[17],
      });
      return { changes: 1 };
    }
    if (sql.startsWith("UPDATE collector_runs SET") && sql.includes("WHERE id = ?")) {
      const row = this.collectorRuns.find((item) => item.id === params[13]);
      if (!row) return { changes: 0 };
      row.finished_at = params[0];
      row.fetched = params[1];
      row.saved = params[5];
      row.ai_pending = params[6];
      row.status = params[11];
      row.error_message = params[12];
      return { changes: 1 };
    }
    if (
      sql.startsWith("UPDATE collector_runs SET") &&
      sql.includes("stale running collector")
    ) {
      const cutoff = params[1];
      let changes = 0;
      for (const row of this.collectorRuns) {
        if (row.status === "running" && String(row.started_at) < String(cutoff)) {
          row.status = "error";
          row.error_message = "stale running collector";
          row.finished_at = params[0];
          changes += 1;
        }
      }
      return { changes };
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
    if (sql.includes("ai_status = 'dismissed'") && sql.includes("WHERE ai_status = ?")) {
      const status = params[1];
      let changes = 0;
      for (const row of this.articles) {
        if (row.ai_status === status) {
          row.ai_status = "dismissed";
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

describe("handleApiRequest", () => {
  const db = new MemoryDatabase();
  const config = loadConfig({ DB: {} as D1Database } satisfies EnvBindings);
  const logger = createLogger({ test: true });

  it("returns health payload", async () => {
    const res = await handleApiRequest(
      new Request("http://localhost/api/health"),
      db,
      config,
      logger
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      environment: string;
      articleCount: number;
    };
    expect(body.status).toBe("ok");
    expect(body.environment).toBe("local");
    expect(body.articleCount).toBe(0);
  });

  it("returns empty articles list", async () => {
    const res = await handleApiRequest(
      new Request("http://localhost/api/articles"),
      db,
      config,
      logger
    );
    const body = (await res.json()) as {
      total: number;
      items: unknown[];
    };
    expect(res.status).toBe(200);
    expect(body.total).toBe(0);
    expect(body.items).toEqual([]);
  });

  it("admin collector run returns stats in mock mode", async () => {
    const res = await handleApiRequest(
      new Request(
        "http://localhost/api/admin/source/gdelt_gkg/run?fixture=empty",
        { method: "POST" }
      ),
      db,
      config,
      logger
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { source: string; status: string };
    expect(body.source).toBe("gdelt_gkg");
    expect(body.status).toBe("ok");
  });

  it("lists collector run history", async () => {
    const res = await handleApiRequest(
      new Request("http://localhost/api/collector-runs"),
      db,
      config,
      logger
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      total: number;
      items: Array<{ sourceId: string }>;
    };
    expect(body.total).toBeGreaterThan(0);
    expect(body.items[0]?.sourceId).toBe("gdelt_gkg");
  });

  it("returns collector status with next run time", async () => {
    const res = await handleApiRequest(
      new Request("http://localhost/api/collector-status"),
      db,
      config,
      logger
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      running: boolean;
      intervalMinutes: number;
      nextRunAt: string;
    };
    expect(body.running).toBe(false);
    expect(body.intervalMinutes).toBe(15);
    expect(Number.isNaN(Date.parse(body.nextRunAt))).toBe(false);
  });

  it("runs all collectors from admin endpoint", async () => {
    const res = await handleApiRequest(
      new Request(
        "http://localhost/api/admin/collectors/run?fixture=empty",
        { method: "POST" }
      ),
      db,
      config,
      logger
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      items: Array<{ source: string; status: string }>;
    };
    expect(body.status).toBe("ok");
    expect(body.items.map((item) => item.source)).toEqual([
      "gdelt_gkg",
      "gdelt_events",
    ]);
  });

  it("admin ai process returns empty queue stats", async () => {
    const res = await handleApiRequest(
      new Request("http://localhost/api/admin/ai/process", { method: "POST" }),
      db,
      config,
      logger
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      claimed: number;
      provider: string;
    };
    expect(body.status).toBe("ok");
    expect(body.claimed).toBe(0);
    expect(body.provider).toMatch(/^mock/);
  });

  it("lists ai call history", async () => {
    db.aiCalls.push({
      id: "c1",
      article_id: "a1",
      article_title: "NVIDIA news",
      provider: "mock",
      model: "mock",
      status: "ok",
      started_at: "2026-08-26T00:00:00.000Z",
      finished_at: "2026-08-26T00:00:01.000Z",
      duration_ms: 12,
      prompt_tokens: 10,
      completion_tokens: 20,
      total_tokens: 30,
      messages_json: JSON.stringify([
        { role: "user", content: "请分析" },
        { role: "assistant", content: "{}" },
      ]),
      response_text: "{}",
      error_message: null,
      process_run_id: "ai_1",
      http_status: 200,
      finish_reason: "stop",
    });
    const res = await handleApiRequest(
      new Request("http://localhost/api/ai-calls"),
      db,
      config,
      logger
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      total: number;
      items: Array<{ articleTitle: string; totalTokens: number }>;
      summary: { total: number };
    };
    expect(body.total).toBe(1);
    expect(body.summary.total).toBe(1);
    expect(body.items[0]?.articleTitle).toBe("NVIDIA news");
    expect(body.items[0]?.totalTokens).toBe(30);
  });

  it("dismisses failed queue items", async () => {
    db.articles.push({ id: "fail-1", ai_status: "failed" });
    db.articles.push({ id: "pend-1", ai_status: "pending" });
    const res = await handleApiRequest(
      new Request("http://localhost/api/queue/dismiss-failed", { method: "POST" }),
      db,
      config,
      logger
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { dismissed: number };
    expect(body.dismissed).toBe(1);
    expect(db.articles.find((row) => row.id === "fail-1")?.ai_status).toBe(
      "dismissed"
    );
    expect(db.articles.find((row) => row.id === "pend-1")?.ai_status).toBe(
      "pending"
    );
  });

  it("returns 404 for unknown routes", async () => {
    const res = await handleApiRequest(
      new Request("http://localhost/api/nope"),
      db,
      config,
      logger
    );
    expect(res.status).toBe(404);
  });
});
