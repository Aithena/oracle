import type { Database } from "../db/Database";
import {
  countArticles,
  countArticlesByAiStatus,
  countQueueArticles,
  getArticleById,
  listQueueArticles,
  queryArticlePage,
  resetStuckProcessing,
  retryAllFailed,
  retryArticleAi,
  retrySkippedHighPriority,
  requeueMissingChineseTitles,
  setArticleAiPriority,
  skipArticleAi,
  dismissArticleAi,
  dismissQueueByStatus,
  toArticleApiView,
} from "../db/articles";
import {
  getStatsSnapshot,
  listCategoryCounts,
  listKeywordCounts,
} from "../db/stats";
import { getSourceState, listSourceStates } from "../db/sourceState";
import {
  countCollectorRuns,
  listCollectorRuns,
  toCollectorRunView,
} from "../db/collectorRuns";
import {
  countAiCalls,
  listAiCalls,
  summarizeAiCalls,
  toAiCallView,
} from "../db/aiCalls";
import type { AppConfig } from "../config";
import type { Logger } from "../utils/logger";
import { runAllGdeltCollectors, runCollector } from "../collectors/runCollector";
import { getCollectorRuntimeStatus } from "../collectors/collectorStatus";
import { runAiProcess } from "../processors/ai/processAiQueue";
import type { ArticleAiStatus } from "../db/types";
import {
  getAiSettingsView,
  loadAiSelection,
  saveAiSelection,
} from "../ai/createAIProvider";
import { isAiBackendId } from "../ai/backends";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
    },
  });
}

function notFound(message = "Not found"): Response {
  return json({ error: message }, 404);
}

function badRequest(message: string): Response {
  return json({ error: message }, 400);
}

function parsePositiveInt(
  value: string | null,
  fallback: number,
  max?: number
): number {
  if (!value) return fallback;
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n) || n < 0) return fallback;
  if (max !== undefined && n > max) return max;
  return n;
}

function parseOptionalFloat(value: string | null): number | undefined {
  if (value === null || value === "") return undefined;
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : undefined;
}

function parseOptionalFlag(value: string | null): boolean | undefined {
  if (value === null || value === "") return undefined;
  return value === "1" || value.toLowerCase() === "true";
}

function parseAiSummaryFilter(
  value: string | null
): "summarized" | "unsummarized" | undefined {
  if (value === "summarized" || value === "unsummarized") return value;
  return undefined;
}

async function readJsonBody(
  request: Request
): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    if (typeof body === "object" && body !== null && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // empty body ok
  }
  return {};
}

export async function handleApiRequest(
  request: Request,
  db: Database,
  config: AppConfig,
  logger: Logger
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  logger.debug("api.request", { method, path });

  if (method === "GET" && path === "/api/health") {
    const articleCount = await countArticles(db);
    const aiPending = await countArticlesByAiStatus(db, "pending");
    const aiCompleted = await countArticlesByAiStatus(db, "completed");
    const aiFailed = await countArticlesByAiStatus(db, "failed");
    const aiSelection = await loadAiSelection(db, config);
    const aiSettings = await getAiSettingsView(db, config);
    const active = aiSettings.backends.find((b) => b.id === aiSelection.backend);
    return json({
      status: "ok",
      environment: config.environment,
      gdeltMode: config.gdeltMode,
      aiProvider: config.aiProvider,
      aiBackend: aiSelection.backend,
      aiModel: aiSelection.model,
      aiApiKeyConfigured: Boolean(config.aiApiKey && config.aiApiKey.trim()),
      zhipuApiKeyConfigured: Boolean(
        config.zhipuApiKey && config.zhipuApiKey.trim()
      ),
      siliconflowApiKeyConfigured: Boolean(
        config.siliconflowApiKey && config.siliconflowApiKey.trim()
      ),
      activeBackendConfigured: active?.configured ?? false,
      articleCount,
      aiPending,
      aiCompleted,
      aiFailed,
      time: new Date().toISOString(),
    });
  }

  if (method === "GET" && path === "/api/settings/ai") {
    return json(await getAiSettingsView(db, config));
  }

  if (method === "PUT" && path === "/api/settings/ai") {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return badRequest("Invalid JSON body");
    }
    if (!body || typeof body !== "object") {
      return badRequest("Expected object body");
    }
    const raw = body as { backend?: unknown; model?: unknown };
    if (typeof raw.backend !== "string" || !isAiBackendId(raw.backend)) {
      return badRequest("Invalid backend");
    }
    if (typeof raw.model !== "string" || !raw.model.trim()) {
      return badRequest("Invalid model");
    }
    try {
      const saved = await saveAiSelection(db, {
        backend: raw.backend,
        model: raw.model.trim(),
      });
      const view = await getAiSettingsView(db, config);
      return json({ ...view, backend: saved.backend, model: saved.model });
    } catch (error) {
      return badRequest(error instanceof Error ? error.message : String(error));
    }
  }

  if (method === "GET" && path === "/api/articles") {
    const page = Math.max(1, parsePositiveInt(url.searchParams.get("page"), 1));
    const pageSize = parsePositiveInt(
      url.searchParams.get("pageSize"),
      20,
      100
    );
    const offset = (page - 1) * pageSize;
    const collapseSimilar = parseOptionalFlag(
      url.searchParams.get("collapseSimilar")
    );
    const filter = {
      category: url.searchParams.get("category") ?? undefined,
      keyword: url.searchParams.get("keyword") ?? undefined,
      importanceMin: parseOptionalFloat(url.searchParams.get("importanceMin")),
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      source: url.searchParams.get("source") ?? undefined,
      aiSummary: parseAiSummaryFilter(url.searchParams.get("aiSummary")),
      excludeSkipped: parseOptionalFlag(url.searchParams.get("excludeSkipped")),
      collapseSimilar: collapseSimilar ?? true,
    };
    const { items, total } = await queryArticlePage(db, {
      ...filter,
      limit: pageSize,
      offset,
    });
    return json({
      page,
      pageSize,
      total,
      filter,
      items: items.map(toArticleApiView),
    });
  }

  if (method === "GET" && path.startsWith("/api/articles/")) {
    const id = path.slice("/api/articles/".length);
    if (!id || id.includes("/")) return badRequest("Missing article id");
    const article = await getArticleById(db, id);
    if (!article) return notFound("Article not found");
    return json(toArticleApiView(article));
  }

  if (method === "GET" && path === "/api/queue") {
    const page = Math.max(1, parsePositiveInt(url.searchParams.get("page"), 1));
    const pageSize = parsePositiveInt(
      url.searchParams.get("pageSize"),
      30,
      100
    );
    const statusParam = url.searchParams.get("status") ?? "all";
    const status =
      statusParam === "all" ||
      statusParam === "pending" ||
      statusParam === "processing" ||
      statusParam === "failed" ||
      statusParam === "skipped" ||
      statusParam === "completed"
        ? (statusParam as ArticleAiStatus | "all")
        : "all";

    const sortParam = url.searchParams.get("sort") ?? "priority";
    const sort =
      sortParam === "score" || sortParam === "time" || sortParam === "priority"
        ? sortParam
        : "priority";

    const items = await listQueueArticles(db, {
      status: status === "completed" ? "all" : status,
      limit: pageSize,
      offset: (page - 1) * pageSize,
      sort,
    });
    const total = await countQueueArticles(
      db,
      status === "completed" ? "all" : status
    );
    const summary = {
      pending: await countArticlesByAiStatus(db, "pending"),
      processing: await countArticlesByAiStatus(db, "processing"),
      failed: await countArticlesByAiStatus(db, "failed"),
      skipped: await countArticlesByAiStatus(db, "skipped"),
      completed: await countArticlesByAiStatus(db, "completed"),
    };
    return json({
      page,
      pageSize,
      total,
      status,
      sort,
      summary,
      items: items.map(toArticleApiView),
    });
  }

  if (method === "POST" && path === "/api/queue/process") {
    const batchSize = parsePositiveInt(
      url.searchParams.get("batch"),
      config.aiBatchSize,
      200
    );
    const stats = await runAiProcess(db, config, logger, { batchSize });
    return json(stats, stats.status === "error" ? 500 : 200);
  }

  if (method === "POST" && path === "/api/queue/retry-failed") {
    const changed = await retryAllFailed(db);
    return json({ retried: changed });
  }

  if (method === "POST" && path === "/api/queue/retry-skipped-high") {
    const changed = await retrySkippedHighPriority(db);
    return json({ retried: changed });
  }

  if (method === "POST" && path === "/api/queue/reset-stuck") {
    const minutes = parsePositiveInt(url.searchParams.get("minutes"), 15, 1440);
    const cutoff = new Date(Date.now() - minutes * 60_000).toISOString();
    const changed = await resetStuckProcessing(db, cutoff);
    return json({ reset: changed, olderThan: cutoff });
  }

  if (method === "POST" && path === "/api/queue/requeue-zh") {
    const limit = parsePositiveInt(url.searchParams.get("limit"), 100, 500);
    const changed = await requeueMissingChineseTitles(db, limit);
    return json({ requeued: changed });
  }

  if (method === "POST" && path === "/api/queue/dismiss-failed") {
    const dismissed = await dismissQueueByStatus(db, "failed");
    return json({ dismissed });
  }

  if (method === "POST" && path === "/api/queue/dismiss-skipped") {
    const dismissed = await dismissQueueByStatus(db, "skipped");
    return json({ dismissed });
  }

  if (path.startsWith("/api/queue/") && path !== "/api/queue/process") {
    const rest = path.slice("/api/queue/".length);
    const [id, action] = rest.split("/");
    if (!id) return badRequest("Missing queue item id");

    if (method === "PATCH" && !action) {
      const body = await readJsonBody(request);
      const priority = Number(body.priority);
      if (![10, 0, -10].includes(priority)) {
        return badRequest("priority must be 10 (high), 0 (normal), or -10 (low)");
      }
      const ok = await setArticleAiPriority(db, id, priority);
      if (!ok) return notFound("Queue item not found");
      const article = await getArticleById(db, id);
      return json(article ? toArticleApiView(article) : { ok: true });
    }

    if (method === "POST" && action === "retry") {
      const ok = await retryArticleAi(db, id, {
        resetAttempts: true,
        boostPriority: url.searchParams.get("boost") === "1",
      });
      if (!ok) return notFound("Queue item not found");
      const article = await getArticleById(db, id);
      return json(article ? toArticleApiView(article) : { ok: true });
    }

    if (method === "POST" && action === "skip") {
      const ok = await skipArticleAi(db, id);
      if (!ok) return notFound("Queue item not found or not skippable");
      const article = await getArticleById(db, id);
      return json(article ? toArticleApiView(article) : { ok: true });
    }

    if (method === "POST" && action === "dismiss") {
      const ok = await dismissArticleAi(db, id);
      if (!ok) return notFound("Queue item not found or not dismissable");
      const article = await getArticleById(db, id);
      return json(article ? toArticleApiView(article) : { ok: true });
    }
  }

  if (method === "GET" && path === "/api/sources") {
    const sources = await listSourceStates(db);
    return json({ items: sources });
  }

  if (method === "GET" && path === "/api/collector-status") {
    const status = await getCollectorRuntimeStatus(db, config);
    return json(status);
  }

  if (method === "POST" && path === "/api/admin/collectors/run") {
    const current = await getCollectorRuntimeStatus(db, config);
    if (current.running) {
      return json(current, 409);
    }
    try {
      const fixture = url.searchParams.get("fixture") ?? undefined;
      const items = await runAllGdeltCollectors(db, config, logger, { fixture });
      const failed = items.some((item) => item.status === "error");
      return json(
        {
          status: failed ? "error" : "ok",
          items,
        },
        failed ? 500 : 200
      );
    } catch (error) {
      return json(
        {
          error: error instanceof Error ? error.message : String(error),
        },
        400
      );
    }
  }

  if (method === "GET" && path === "/api/collector-runs") {
    const page = Math.max(1, parsePositiveInt(url.searchParams.get("page"), 1));
    const pageSize = parsePositiveInt(
      url.searchParams.get("pageSize"),
      20,
      100
    );
    const sourceId = url.searchParams.get("source") ?? undefined;
    const items = await listCollectorRuns(db, {
      sourceId,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });
    const total = await countCollectorRuns(db, sourceId);
    return json({
      page,
      pageSize,
      total,
      source: sourceId ?? null,
      items: items.map(toCollectorRunView),
    });
  }

  if (method === "GET" && path === "/api/ai-calls") {
    const page = Math.max(1, parsePositiveInt(url.searchParams.get("page"), 1));
    const pageSize = parsePositiveInt(
      url.searchParams.get("pageSize"),
      20,
      100
    );
    const statusParam = url.searchParams.get("status");
    const status =
      statusParam === "ok" || statusParam === "error" ? statusParam : undefined;
    const items = await listAiCalls(db, {
      status,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });
    const total = await countAiCalls(db, status);
    const summary = await summarizeAiCalls(db, status);
    return json({
      page,
      pageSize,
      total,
      status: status ?? "all",
      summary,
      items: items.map(toAiCallView),
    });
  }

  if (
    method === "GET" &&
    path.startsWith("/api/sources/") &&
    path.endsWith("/status")
  ) {
    const sourceId = path.slice("/api/sources/".length, -"/status".length);
    if (!sourceId) return badRequest("Missing source id");
    const source = await getSourceState(db, sourceId);
    if (!source) return notFound("Source not found");
    return json(source);
  }

  if (method === "GET" && path === "/api/stats") {
    const stats = await getStatsSnapshot(db, {
      environment: config.environment,
      aiProvider: config.aiProvider,
    });
    return json(stats);
  }

  if (method === "GET" && path === "/api/categories") {
    const items = await listCategoryCounts(db);
    return json({ items });
  }

  if (method === "GET" && path === "/api/keywords") {
    const limit = parsePositiveInt(url.searchParams.get("limit"), 50, 200);
    const items = await listKeywordCounts(db, limit);
    return json({ items });
  }

  if (
    method === "POST" &&
    path.startsWith("/api/admin/source/") &&
    path.endsWith("/run")
  ) {
    const sourceId = path.slice("/api/admin/source/".length, -"/run".length);
    if (!sourceId) return badRequest("Missing source id");

    const current = await getCollectorRuntimeStatus(db, config);
    if (current.running) {
      return json(current, 409);
    }

    try {
      const fixture = url.searchParams.get("fixture") ?? undefined;
      const stats = await runCollector(db, config, logger, {
        sourceId,
        fixture,
      });
      const status = stats.status === "error" ? 500 : 200;
      return json(stats, status);
    } catch (error) {
      return json(
        {
          error: error instanceof Error ? error.message : String(error),
        },
        400
      );
    }
  }

  if (method === "POST" && path === "/api/admin/ai/process") {
    try {
      const batchSize = parsePositiveInt(
        url.searchParams.get("batch"),
        config.aiBatchSize,
        200
      );
      const stats = await runAiProcess(db, config, logger, { batchSize });
      const status = stats.status === "error" ? 500 : 200;
      return json(stats, status);
    } catch (error) {
      return json(
        {
          error: error instanceof Error ? error.message : String(error),
        },
        400
      );
    }
  }

  return notFound();
}
