import type { Database } from "./Database";
import type { ArticleAiStatus, ArticleRow } from "./types";
import { SCORE_HIGH_MIN } from "../processors/filter/preScore";
import { COLLAPSE_WINDOW, collapseSimilarArticles } from "../processors/dedup/dedup";

export interface ArticleListFilter {
  category?: string;
  keyword?: string;
  importanceMin?: number;
  from?: string;
  to?: string;
  source?: string;
  aiStatus?: ArticleAiStatus;
  /** Feed filter: articles with AI summary vs without. */
  aiSummary?: "summarized" | "unsummarized";
  /** Pre-score ≥ 80, or legacy rows that were not skipped/dismissed. */
  excludeSkipped?: boolean;
  /** Collapse same-event reprints. Default true for list/count helpers that opt in. */
  collapseSimilar?: boolean;
}

export interface ArticleQueryOptions extends ArticleListFilter {
  limit?: number;
  offset?: number;
}

export interface SqlParts {
  whereSql: string;
  params: unknown[];
}

/**
 * Build parameterized WHERE clause for article list/count queries.
 */
export function buildArticleFilterSql(filter: ArticleListFilter = {}): SqlParts {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filter.category) {
    clauses.push("category = ?");
    params.push(filter.category);
  }
  if (filter.source) {
    clauses.push("source = ?");
    params.push(filter.source);
  }
  if (filter.aiStatus) {
    clauses.push("ai_status = ?");
    params.push(filter.aiStatus);
  }
  if (filter.aiSummary === "summarized") {
    clauses.push("ai_status = ?");
    params.push("completed");
  } else if (filter.aiSummary === "unsummarized") {
    clauses.push("ai_status != ?");
    params.push("completed");
  }
  if (filter.excludeSkipped) {
    clauses.push(
      "(pre_score >= ? OR (pre_score IS NULL AND ai_status NOT IN ('skipped', 'dismissed')))"
    );
    params.push(SCORE_HIGH_MIN);
  }
  if (filter.importanceMin !== undefined) {
    clauses.push("importance >= ?");
    params.push(filter.importanceMin);
  }
  if (filter.from) {
    clauses.push("published_at >= ?");
    params.push(filter.from);
  }
  if (filter.to) {
    clauses.push("published_at <= ?");
    params.push(filter.to);
  }
  if (filter.keyword) {
    // keywords stored as JSON text array, e.g. ["AI","NVIDIA"]
    clauses.push("keywords LIKE ?");
    params.push(`%"${filter.keyword}"%`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  return { whereSql, params };
}

export interface ArticleApiView {
  id: string;
  source: string;
  sourceDocumentId: string | null;
  title: string;
  url: string;
  publishedAt: string;
  collectedAt: string;
  language: string | null;
  summary: string | null;
  keyPoints: string[] | null;
  keywords: string[] | null;
  entities: unknown[] | null;
  category: string | null;
  importance: number | null;
  contentHash: string;
  aiStatus: ArticleAiStatus;
  aiPriority: number;
  aiAttempts: number;
  aiMaxAttempts: number;
  aiLastError: string | null;
  aiQueuedAt: string | null;
  titleZh: string | null;
  /** Prefer Chinese title for UI. */
  displayTitle: string;
  preScore?: number | null;
  filterReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

function parseJsonArray(value: string | null): unknown[] | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function toArticleApiView(row: ArticleRow): ArticleApiView {
  return {
    id: row.id,
    source: row.source,
    sourceDocumentId: row.source_document_id,
    title: row.title,
    url: row.url,
    publishedAt: row.published_at,
    collectedAt: row.collected_at,
    language: row.language,
    summary: row.summary,
    keyPoints: parseJsonArray(row.key_points) as string[] | null,
    keywords: parseJsonArray(row.keywords) as string[] | null,
    entities: parseJsonArray(row.entities),
    category: row.category,
    importance: row.importance,
    contentHash: row.content_hash,
    aiStatus: row.ai_status,
    aiPriority: row.ai_priority ?? 0,
    aiAttempts: row.ai_attempts ?? 0,
    aiMaxAttempts: row.ai_max_attempts ?? 3,
    aiLastError: row.ai_last_error ?? null,
    aiQueuedAt: row.ai_queued_at ?? null,
    titleZh: row.title_zh ?? null,
    displayTitle: (row.title_zh && row.title_zh.trim()) || row.title,
    preScore: row.pre_score ?? null,
    filterReason: row.filter_reason ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function listArticlesRaw(
  db: Database,
  options: ArticleQueryOptions = {}
): Promise<ArticleRow[]> {
  const limit = options.limit ?? 20;
  const offset = options.offset ?? 0;
  const { whereSql, params } = buildArticleFilterSql(options);
  return db.query<ArticleRow>(
    `SELECT * FROM articles
     ${whereSql}
     ORDER BY importance DESC, published_at DESC
     LIMIT ? OFFSET ?`,
    ...params,
    limit,
    offset
  );
}

async function countArticlesRaw(
  db: Database,
  filter: ArticleListFilter = {}
): Promise<number> {
  const { whereSql, params } = buildArticleFilterSql(filter);
  const row = await db.queryFirst<{ count: number }>(
    `SELECT COUNT(*) AS count FROM articles ${whereSql}`,
    ...params
  );
  return row?.count ?? 0;
}

async function loadCollapseWindow(
  db: Database,
  filter: ArticleListFilter
): Promise<ArticleRow[]> {
  const { whereSql, params } = buildArticleFilterSql(filter);
  return db.query<ArticleRow>(
    `SELECT * FROM articles
     ${whereSql}
     ORDER BY importance DESC, published_at DESC
     LIMIT ? OFFSET ?`,
    ...params,
    COLLAPSE_WINDOW,
    0
  );
}

export async function queryArticlePage(
  db: Database,
  options: ArticleQueryOptions = {}
): Promise<{ items: ArticleRow[]; total: number }> {
  const collapse = options.collapseSimilar !== false;
  if (!collapse) {
    const items = await listArticlesRaw(db, options);
    const total = await countArticlesRaw(db, options);
    return { items, total };
  }
  const window = await loadCollapseWindow(db, options);
  const collapsed = collapseSimilarArticles(window);
  const offset = options.offset ?? 0;
  const limit = options.limit ?? 20;
  return {
    items: collapsed.slice(offset, offset + limit),
    total: collapsed.length,
  };
}

export async function listArticles(
  db: Database,
  options: ArticleQueryOptions = {}
): Promise<ArticleRow[]> {
  const { items } = await queryArticlePage(db, {
    ...options,
    collapseSimilar: options.collapseSimilar ?? false,
  });
  return items;
}

export async function countArticles(
  db: Database,
  filter: ArticleListFilter = {}
): Promise<number> {
  if (filter.collapseSimilar === true) {
    const window = await loadCollapseWindow(db, filter);
    return collapseSimilarArticles(window).length;
  }
  return countArticlesRaw(db, filter);
}
