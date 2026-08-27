import type { Database } from "./Database";
import type { NormalizedDocument } from "../collectors/base/DataSourceAdapter";
import type { AIResult } from "../ai/types";
import type { ArticleAiStatus, ArticleRow } from "./types";
import { sha256Hex } from "../utils/hash";

export {
  buildArticleFilterSql,
  countArticles,
  listArticles,
  queryArticlePage,
  toArticleApiView,
  type ArticleApiView,
  type ArticleListFilter,
  type ArticleQueryOptions,
} from "./articleQuery";

export async function countArticlesByAiStatus(
  db: Database,
  status: ArticleAiStatus
): Promise<number> {
  const row = await db.queryFirst<{ count: number }>(
    "SELECT COUNT(*) AS count FROM articles WHERE ai_status = ?",
    status
  );
  return row?.count ?? 0;
}

export async function getArticleById(
  db: Database,
  id: string
): Promise<ArticleRow | null> {
  return db.queryFirst<ArticleRow>("SELECT * FROM articles WHERE id = ?", id);
}

/** Pending queue ordered by priority desc, then oldest first. */
export async function listPendingArticles(
  db: Database,
  limit: number
): Promise<ArticleRow[]> {
  return db.query<ArticleRow>(
    `SELECT * FROM articles
     WHERE ai_status = 'pending'
     ORDER BY ai_priority DESC, collected_at ASC
     LIMIT ?`,
    limit
  );
}

export type QueueSort = "priority" | "score" | "time";

function queueSortOrderSql(sort: QueueSort, status: ArticleAiStatus | "all"): string {
  const parts: string[] = [];
  if (status === "all") {
    parts.push(
      `CASE ai_status
         WHEN 'processing' THEN 0
         WHEN 'pending' THEN 1
         WHEN 'failed' THEN 2
         ELSE 3
       END`
    );
  }

  switch (sort) {
    case "score":
      parts.push("pre_score DESC NULLS LAST", "collected_at DESC");
      break;
    case "time":
      parts.push("collected_at DESC");
      break;
    case "priority":
    default:
      parts.push("ai_priority DESC", "collected_at ASC");
      break;
  }

  return parts.join(", ");
}

export async function listQueueArticles(
  db: Database,
  options: {
    status?: ArticleAiStatus | "all";
    limit?: number;
    offset?: number;
    sort?: QueueSort;
  } = {}
): Promise<ArticleRow[]> {
  const limit = options.limit ?? 30;
  const offset = options.offset ?? 0;
  const status = options.status ?? "all";
  const sort = options.sort ?? "priority";
  const orderBy = queueSortOrderSql(sort, status);

  if (status === "all") {
    return db.query<ArticleRow>(
      `SELECT * FROM articles
       WHERE ai_status IN ('pending', 'processing', 'failed', 'skipped')
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      limit,
      offset
    );
  }

  return db.query<ArticleRow>(
    `SELECT * FROM articles
     WHERE ai_status = ?
     ORDER BY ${orderBy}
     LIMIT ? OFFSET ?`,
    status,
    limit,
    offset
  );
}

export async function countQueueArticles(
  db: Database,
  status?: ArticleAiStatus | "all"
): Promise<number> {
  if (!status || status === "all") {
    const row = await db.queryFirst<{ count: number }>(
      `SELECT COUNT(*) AS count FROM articles
       WHERE ai_status IN ('pending', 'processing', 'failed', 'skipped')`
    );
    return row?.count ?? 0;
  }
  return countArticlesByAiStatus(db, status);
}

export async function claimArticlesForProcessing(
  db: Database,
  ids: string[]
): Promise<string[]> {
  if (ids.length === 0) return [];
  const now = new Date().toISOString();
  const claimed: string[] = [];
  for (const id of ids) {
    const result = await db.execute(
      `UPDATE articles
       SET ai_status = 'processing', updated_at = ?
       WHERE id = ? AND ai_status = 'pending'`,
      now,
      id
    );
    if (result.changes > 0) claimed.push(id);
  }
  return claimed;
}

export async function saveArticleAiResult(
  db: Database,
  id: string,
  result: AIResult
): Promise<void> {
  const now = new Date().toISOString();
  await db.execute(
    `UPDATE articles SET
      title_zh = ?,
      summary = ?,
      key_points = ?,
      keywords = ?,
      entities = ?,
      category = ?,
      importance = ?,
      ai_status = 'completed',
      ai_last_error = NULL,
      updated_at = ?
     WHERE id = ?`,
    result.title_zh,
    result.summary,
    JSON.stringify(result.key_points),
    JSON.stringify(result.keywords),
    JSON.stringify(result.entities),
    result.category,
    result.importance,
    now,
    id
  );
}

/** Re-queue completed articles that still lack Chinese titles. */
export async function requeueMissingChineseTitles(
  db: Database,
  limit = 100
): Promise<number> {
  const now = new Date().toISOString();
  const rows = await db.query<{ id: string }>(
    `SELECT id FROM articles
     WHERE ai_status = 'completed'
       AND (title_zh IS NULL OR TRIM(title_zh) = '')
     ORDER BY collected_at DESC
     LIMIT ?`,
    limit
  );
  let changed = 0;
  for (const row of rows) {
    const result = await db.execute(
      `UPDATE articles SET
        ai_status = 'pending',
        ai_attempts = 0,
        ai_last_error = NULL,
        ai_priority = CASE WHEN ai_priority < 10 THEN 10 ELSE ai_priority END,
        updated_at = ?
       WHERE id = ?`,
      now,
      row.id
    );
    changed += result.changes;
  }
  return changed;
}

export async function recordAiAttemptFailure(
  db: Database,
  id: string,
  errorMessage: string,
  attempts: number,
  maxAttempts: number
): Promise<"pending" | "failed"> {
  const now = new Date().toISOString();
  const nextStatus = attempts >= maxAttempts ? "failed" : "pending";
  await db.execute(
    `UPDATE articles SET
      ai_status = ?,
      ai_attempts = ?,
      ai_last_error = ?,
      updated_at = ?
     WHERE id = ?`,
    nextStatus,
    attempts,
    errorMessage.slice(0, 1000),
    now,
    id
  );
  return nextStatus;
}

export async function markArticleAiFailed(
  db: Database,
  id: string,
  errorMessage?: string
): Promise<void> {
  const now = new Date().toISOString();
  await db.execute(
    `UPDATE articles
     SET ai_status = 'failed',
         ai_last_error = COALESCE(?, ai_last_error),
         updated_at = ?
     WHERE id = ?`,
    errorMessage ?? null,
    now,
    id
  );
}

export async function setArticleAiPriority(
  db: Database,
  id: string,
  priority: number
): Promise<boolean> {
  const now = new Date().toISOString();
  const result = await db.execute(
    `UPDATE articles SET ai_priority = ?, updated_at = ? WHERE id = ?`,
    priority,
    now,
    id
  );
  return result.changes > 0;
}

export async function retryArticleAi(
  db: Database,
  id: string,
  options: { resetAttempts?: boolean; boostPriority?: boolean } = {}
): Promise<boolean> {
  const now = new Date().toISOString();
  const article = await getArticleById(db, id);
  if (!article) return false;

  // Explicit retry works for failed / skipped / stuck processing / completed / pending.
  const attempts = options.resetAttempts ? 0 : article.ai_attempts;
  const priority = options.boostPriority
    ? Math.max(article.ai_priority, 10)
    : article.ai_priority;

  const result = await db.execute(
    `UPDATE articles SET
      ai_status = 'pending',
      ai_attempts = ?,
      ai_priority = ?,
      ai_last_error = NULL,
      ai_queued_at = COALESCE(ai_queued_at, ?),
      updated_at = ?
     WHERE id = ?`,
    attempts,
    priority,
    now,
    now,
    id
  );
  return result.changes > 0;
}

export async function skipArticleAi(db: Database, id: string): Promise<boolean> {
  const now = new Date().toISOString();
  const result = await db.execute(
    `UPDATE articles SET
      ai_status = 'skipped',
      ai_last_error = NULL,
      updated_at = ?
     WHERE id = ? AND ai_status IN ('pending', 'failed', 'processing')`,
    now,
    id
  );
  return result.changes > 0;
}

export async function dismissArticleAi(
  db: Database,
  id: string
): Promise<boolean> {
  const now = new Date().toISOString();
  const result = await db.execute(
    `UPDATE articles SET
      ai_status = 'dismissed',
      updated_at = ?
     WHERE id = ? AND ai_status IN ('pending', 'processing', 'failed', 'skipped')`,
    now,
    id
  );
  return result.changes > 0;
}

export async function dismissQueueByStatus(
  db: Database,
  status: "failed" | "skipped"
): Promise<number> {
  const now = new Date().toISOString();
  const result = await db.execute(
    `UPDATE articles SET
      ai_status = 'dismissed',
      updated_at = ?
     WHERE ai_status = ?`,
    now,
    status
  );
  return result.changes;
}

export async function resetStuckProcessing(
  db: Database,
  olderThanIso: string
): Promise<number> {
  const now = new Date().toISOString();
  const result = await db.execute(
    `UPDATE articles SET
      ai_status = 'pending',
      updated_at = ?
     WHERE ai_status = 'processing' AND updated_at < ?`,
    now,
    olderThanIso
  );
  return result.changes;
}

export async function retryAllFailed(db: Database): Promise<number> {
  const now = new Date().toISOString();
  const result = await db.execute(
    `UPDATE articles SET
      ai_status = 'pending',
      ai_attempts = 0,
      ai_last_error = NULL,
      updated_at = ?
     WHERE ai_status = 'failed'`,
    now
  );
  return result.changes;
}

/** Re-queue items that were high-value at ingest but later marked skipped. */
export async function retrySkippedHighPriority(db: Database): Promise<number> {
  const now = new Date().toISOString();
  const result = await db.execute(
    `UPDATE articles SET
      ai_status = 'pending',
      ai_attempts = 0,
      ai_last_error = NULL,
      ai_queued_at = COALESCE(ai_queued_at, ?),
      updated_at = ?
     WHERE ai_status = 'skipped' AND ai_priority >= 10`,
    now,
    now
  );
  return result.changes;
}

export async function insertArticle(
  db: Database,
  doc: NormalizedDocument,
  extras: {
    aiStatus?: ArticleAiStatus;
    aiPriority?: number;
    preScore?: number | null;
    filterReason?: string | null;
  } = {}
): Promise<{ inserted: boolean; id: string }> {
  const id = (await sha256Hex(`${doc.source}|${doc.url}`)).slice(0, 32);
  const now = new Date().toISOString();
  const aiStatus = extras.aiStatus ?? "pending";
  const queuedAt = aiStatus === "pending" ? now : null;
  const result = await db.execute(
    `INSERT OR IGNORE INTO articles (
      id, source, source_document_id, title, url,
      published_at, collected_at, language, content,
      summary, key_points, keywords, entities,
      category, importance, content_hash, ai_status,
      ai_priority, ai_attempts, ai_max_attempts, ai_last_error, ai_queued_at,
      created_at, updated_at, pre_score, filter_reason
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, NULL, ?, ?, ?, 0, 3, NULL, ?, ?, ?, ?, ?)`,
    id,
    doc.source,
    doc.sourceDocumentId,
    doc.title,
    doc.url,
    doc.publishedAt,
    doc.collectedAt,
    doc.language,
    doc.content ?? null,
    doc.contentHash,
    aiStatus,
    extras.aiPriority ?? 0,
    queuedAt,
    now,
    now,
    extras.preScore ?? null,
    extras.filterReason ?? null
  );

  return { inserted: result.changes > 0, id };
}
