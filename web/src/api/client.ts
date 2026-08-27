import type {
  AiCallListResponse,
  AiProcessStats,
  AiSettingsResponse,
  Article,
  ArticleListQuery,
  ArticleListResponse,
  CategoryCount,
  CollectorRunListResponse,
  CollectorRunAllResponse,
  CollectorStatus,
  HealthResponse,
  QueueListResponse,
  RequeueResult,
  SourceState,
  StatsSnapshot,
} from "./types";

async function parseJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const res = await fetch(path, {
    method: options.method ?? "GET",
    headers: options.body
      ? { "content-type": "application/json" }
      : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status} ${text.slice(0, 160)}`);
  }
  return (await res.json()) as T;
}

/** Process returns 500 with a JSON stats body when provider setup fails. */
export async function processQueueBatch(): Promise<AiProcessStats> {
  const res = await fetch("/api/queue/process", { method: "POST" });
  const data = (await parseJson(res)) as AiProcessStats;
  if (!res.ok || data.status === "error") {
    throw new Error(
      data.errorMessage ||
        `处理失败（${res.status}）：领取 ${data.claimed ?? 0}，成功 ${data.completed ?? 0}`
    );
  }
  return data;
}

export function getHealth(): Promise<HealthResponse> {
  return api("/api/health");
}

export function getStats(): Promise<StatsSnapshot> {
  return api("/api/stats");
}

export function listArticles(
  query: ArticleListQuery = {}
): Promise<ArticleListResponse> {
  const q = new URLSearchParams();
  q.set("page", String(query.page ?? 1));
  q.set("pageSize", String(query.pageSize ?? 20));
  if (query.category) q.set("category", query.category);
  if (query.keyword) q.set("keyword", query.keyword);
  if (query.importanceMin !== undefined && query.importanceMin !== "") {
    q.set("importanceMin", String(query.importanceMin));
  }
  if (query.source) q.set("source", query.source);
  if (query.aiSummary) q.set("aiSummary", query.aiSummary);
  if (query.excludeSkipped) q.set("excludeSkipped", "1");
  return api(`/api/articles?${q}`);
}

export function getArticle(id: string): Promise<Article> {
  return api(`/api/articles/${encodeURIComponent(id)}`);
}

export function listCategories(): Promise<{ items: CategoryCount[] }> {
  return api("/api/categories");
}

export function listSources(): Promise<{ items: SourceState[] }> {
  return api("/api/sources");
}

export function listCollectorRuns(
  query: { source?: string; page?: number; pageSize?: number } = {}
): Promise<CollectorRunListResponse> {
  const q = new URLSearchParams();
  q.set("page", String(query.page ?? 1));
  q.set("pageSize", String(query.pageSize ?? 20));
  if (query.source) q.set("source", query.source);
  return api(`/api/collector-runs?${q}`);
}

export function getCollectorStatus(): Promise<CollectorStatus> {
  return api("/api/collector-status");
}

export function listAiCalls(
  query: { status?: string; page?: number; pageSize?: number } = {}
): Promise<AiCallListResponse> {
  const q = new URLSearchParams();
  q.set("page", String(query.page ?? 1));
  q.set("pageSize", String(query.pageSize ?? 20));
  if (query.status && query.status !== "all") q.set("status", query.status);
  return api(`/api/ai-calls?${q}`);
}

export async function runCollectors(): Promise<CollectorRunAllResponse> {
  const res = await fetch("/api/admin/collectors/run", { method: "POST" });
  const data = (await parseJson(res)) as CollectorRunAllResponse & CollectorStatus;
  if (res.status === 409) {
    return {
      status: "running",
      items: [],
    };
  }
  if (!res.ok) {
    const message =
      (data as { error?: string }).error ||
      `拉取失败（${res.status}）`;
    throw new Error(message);
  }
  return data;
}

export function listQueue(
  status: string,
  options: { page?: number; pageSize?: number; sort?: string } = {}
): Promise<QueueListResponse> {
  const q = new URLSearchParams();
  q.set("status", status);
  q.set("page", String(options.page ?? 1));
  q.set("pageSize", String(options.pageSize ?? 40));
  if (options.sort && options.sort !== "priority") {
    q.set("sort", options.sort);
  }
  return api(`/api/queue?${q}`);
}

export function retryAllFailed(): Promise<{ retried: number }> {
  return api("/api/queue/retry-failed", { method: "POST" });
}

export function retrySkippedHigh(): Promise<{ retried: number }> {
  return api("/api/queue/retry-skipped-high", { method: "POST" });
}

export function resetStuck(minutes = 15): Promise<{ reset: number }> {
  return api(`/api/queue/reset-stuck?minutes=${minutes}`, { method: "POST" });
}

export function requeueMissingZh(limit = 200): Promise<RequeueResult> {
  return api(`/api/queue/requeue-zh?limit=${limit}`, { method: "POST" });
}

export function setQueuePriority(
  id: string,
  priority: 10 | 0 | -10
): Promise<Article> {
  return api(`/api/queue/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { priority },
  });
}

export function retryQueueItem(id: string): Promise<Article> {
  return api(`/api/queue/${encodeURIComponent(id)}/retry?boost=1`, {
    method: "POST",
  });
}

export function skipQueueItem(id: string): Promise<Article> {
  return api(`/api/queue/${encodeURIComponent(id)}/skip`, { method: "POST" });
}

export function dismissQueueItem(id: string): Promise<Article> {
  return api(`/api/queue/${encodeURIComponent(id)}/dismiss`, { method: "POST" });
}

export function dismissFailedQueue(): Promise<{ dismissed: number }> {
  return api("/api/queue/dismiss-failed", { method: "POST" });
}

export function dismissSkippedQueue(): Promise<{ dismissed: number }> {
  return api("/api/queue/dismiss-skipped", { method: "POST" });
}

export function getAiSettings(): Promise<AiSettingsResponse> {
  return api("/api/settings/ai");
}

export function updateAiSettings(body: {
  backend: string;
  model: string;
}): Promise<AiSettingsResponse> {
  return api("/api/settings/ai", { method: "PUT", body });
}
