import type { Database } from "./Database";
import { countArticles, countArticlesByAiStatus } from "./articles";
import { listSourceStates } from "./sourceState";

export interface CategoryCount {
  category: string;
  count: number;
}

export interface KeywordCount {
  keyword: string;
  count: number;
}

export interface StatsSnapshot {
  articleCount: number;
  highImportanceCount: number;
  todayCollectedCount: number;
  aiPending: number;
  aiProcessing: number;
  aiCompleted: number;
  aiFailed: number;
  sourceCount: number;
  healthySourceCount: number;
  categories: CategoryCount[];
  topKeywords: KeywordCount[];
  environment?: string;
  aiProvider?: string;
}

export async function listCategoryCounts(
  db: Database,
  limit = 50
): Promise<CategoryCount[]> {
  return db.query<CategoryCount>(
    `SELECT category AS category, COUNT(*) AS count
     FROM articles
     WHERE category IS NOT NULL AND category != ''
     GROUP BY category
     ORDER BY count DESC, category ASC
     LIMIT ?`,
    limit
  );
}

/**
 * Aggregate keywords from JSON text arrays via json_each (SQLite/D1).
 */
export async function listKeywordCounts(
  db: Database,
  limit = 50
): Promise<KeywordCount[]> {
  try {
    return await db.query<KeywordCount>(
      `SELECT je.value AS keyword, COUNT(*) AS count
       FROM articles, json_each(articles.keywords) AS je
       WHERE articles.keywords IS NOT NULL
         AND je.value IS NOT NULL
         AND TRIM(je.value) != ''
       GROUP BY je.value
       ORDER BY count DESC, keyword ASC
       LIMIT ?`,
      limit
    );
  } catch {
    const rows = await db.query<{ keywords: string | null }>(
      `SELECT keywords FROM articles WHERE keywords IS NOT NULL`
    );
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (!row.keywords) continue;
      try {
        const parsed: unknown = JSON.parse(row.keywords);
        if (!Array.isArray(parsed)) continue;
        for (const item of parsed) {
          if (typeof item !== "string" || !item.trim()) continue;
          counts.set(item, (counts.get(item) ?? 0) + 1);
        }
      } catch {
        // ignore bad JSON
      }
    }
    return [...counts.entries()]
      .map(([keyword, count]) => ({ keyword, count }))
      .sort((a, b) => b.count - a.count || a.keyword.localeCompare(b.keyword))
      .slice(0, limit);
  }
}

export async function getStatsSnapshot(
  db: Database,
  extras: { environment?: string; aiProvider?: string } = {}
): Promise<StatsSnapshot> {
  const today = new Date().toISOString().slice(0, 10);
  const articleCount = await countArticles(db);
  const highImportanceCount = await countArticles(db, { excludeSkipped: true });
  const collectedTodayRow = await db.queryFirst<{ count: number }>(
    `SELECT COUNT(*) AS count FROM articles WHERE collected_at >= ?`,
    `${today}T00:00:00.000Z`
  );

  const sources = await listSourceStates(db);
  const categories = await listCategoryCounts(db, 20);
  const topKeywords = await listKeywordCounts(db, 20);

  return {
    articleCount,
    highImportanceCount,
    todayCollectedCount: collectedTodayRow?.count ?? 0,
    aiPending: await countArticlesByAiStatus(db, "pending"),
    aiProcessing: await countArticlesByAiStatus(db, "processing"),
    aiCompleted: await countArticlesByAiStatus(db, "completed"),
    aiFailed: await countArticlesByAiStatus(db, "failed"),
    sourceCount: sources.length,
    healthySourceCount: sources.filter((s) => s.status === "healthy").length,
    categories,
    topKeywords,
    environment: extras.environment,
    aiProvider: extras.aiProvider,
  };
}
