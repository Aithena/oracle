import type { Database } from "../../db/Database";
import type { NormalizedDocument } from "../../collectors/base/DataSourceAdapter";

export type DedupReason = "url" | "content_hash" | "title_similar";

export interface DedupResult {
  duplicate: boolean;
  reason?: DedupReason;
}

function tokenizeTitle(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]+/gu, " ")
      .split(/\s+/)
      .filter((t) => t.length > 1)
  );
}

/** Simple Jaccard similarity over title tokens. */
export function titleSimilarity(a: string, b: string): number {
  const ta = tokenizeTitle(a);
  const tb = tokenizeTitle(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) {
    if (tb.has(t)) inter += 1;
  }
  const union = ta.size + tb.size - inter;
  return union === 0 ? 0 : inter / union;
}

export async function isDuplicateDocument(
  db: Database,
  doc: NormalizedDocument,
  batchSeen: {
    urls: Set<string>;
    hashes: Set<string>;
    titles: string[];
  },
  titleThreshold = 0.85
): Promise<DedupResult> {
  const urlKey = doc.url.toLowerCase();
  if (batchSeen.urls.has(urlKey)) {
    return { duplicate: true, reason: "url" };
  }

  if (batchSeen.hashes.has(doc.contentHash)) {
    return { duplicate: true, reason: "content_hash" };
  }

  for (const title of batchSeen.titles) {
    if (titleSimilarity(doc.title, title) >= titleThreshold) {
      return { duplicate: true, reason: "title_similar" };
    }
  }

  const byUrl = await db.queryFirst<{ id: string }>(
    "SELECT id FROM articles WHERE url = ? LIMIT 1",
    doc.url
  );
  if (byUrl) return { duplicate: true, reason: "url" };

  const byHash = await db.queryFirst<{ id: string }>(
    "SELECT id FROM articles WHERE content_hash = ? LIMIT 1",
    doc.contentHash
  );
  if (byHash) return { duplicate: true, reason: "content_hash" };

  const recent = await db.query<{ title: string }>(
    `SELECT title FROM articles
     WHERE source = ?
     ORDER BY collected_at DESC
     LIMIT 50`,
    doc.source
  );
  for (const row of recent) {
    if (titleSimilarity(doc.title, row.title) >= titleThreshold) {
      return { duplicate: true, reason: "title_similar" };
    }
  }

  return { duplicate: false };
}

export function rememberInBatch(
  batchSeen: {
    urls: Set<string>;
    hashes: Set<string>;
    titles: string[];
  },
  doc: NormalizedDocument
): void {
  batchSeen.urls.add(doc.url.toLowerCase());
  batchSeen.hashes.add(doc.contentHash);
  batchSeen.titles.push(doc.title);
}
