import type { Database } from "./Database";
import type { CollectorRunRow } from "./types";

export interface CollectorRunInput {
  runId: string;
  source: string;
  startedAt: string;
  finishedAt: string;
  fetched: number;
  normalized: number;
  duplicates: number;
  filtered: number;
  saved: number;
  aiPending: number;
  errors: number;
  durationMs: number;
  cursorBefore: string | null;
  cursorAfter: string | null;
  status: string;
  errorMessage?: string;
}

export interface CollectorRunView {
  runId: string;
  sourceId: string;
  startedAt: string;
  finishedAt: string;
  fetched: number;
  normalized: number;
  duplicates: number;
  filtered: number;
  saved: number;
  aiPending: number;
  errors: number;
  durationMs: number;
  cursorBefore: string | null;
  cursorAfter: string | null;
  status: string;
  errorMessage: string | null;
}

export function toCollectorRunView(row: CollectorRunRow): CollectorRunView {
  return {
    runId: row.id,
    sourceId: row.source_id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    fetched: row.fetched,
    normalized: row.normalized,
    duplicates: row.duplicates,
    filtered: row.filtered,
    saved: row.saved,
    aiPending: row.ai_pending,
    errors: row.errors,
    durationMs: row.duration_ms,
    cursorBefore: row.cursor_before,
    cursorAfter: row.cursor_after,
    status: row.status,
    errorMessage: row.error_message,
  };
}

export async function insertCollectorRun(
  db: Database,
  stats: CollectorRunInput
): Promise<void> {
  await db.execute(
    `INSERT INTO collector_runs (
      id, source_id, started_at, finished_at,
      fetched, normalized, duplicates, filtered, saved, ai_pending,
      errors, duration_ms, cursor_before, cursor_after, status, error_message
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    stats.runId,
    stats.source,
    stats.startedAt,
    stats.finishedAt,
    stats.fetched,
    stats.normalized,
    stats.duplicates,
    stats.filtered,
    stats.saved,
    stats.aiPending,
    stats.errors,
    stats.durationMs,
    stats.cursorBefore,
    stats.cursorAfter,
    stats.status,
    stats.errorMessage ?? null
  );
}

export async function updateCollectorRun(
  db: Database,
  stats: CollectorRunInput
): Promise<number> {
  const result = await db.execute(
    `UPDATE collector_runs SET
      finished_at = ?,
      fetched = ?,
      normalized = ?,
      duplicates = ?,
      filtered = ?,
      saved = ?,
      ai_pending = ?,
      errors = ?,
      duration_ms = ?,
      cursor_before = ?,
      cursor_after = ?,
      status = ?,
      error_message = ?
     WHERE id = ?`,
    stats.finishedAt,
    stats.fetched,
    stats.normalized,
    stats.duplicates,
    stats.filtered,
    stats.saved,
    stats.aiPending,
    stats.errors,
    stats.durationMs,
    stats.cursorBefore,
    stats.cursorAfter,
    stats.status,
    stats.errorMessage ?? null,
    stats.runId
  );
  return result.changes;
}

export async function listRunningCollectorRuns(
  db: Database
): Promise<CollectorRunRow[]> {
  return db.query<CollectorRunRow>(
    `SELECT * FROM collector_runs
     WHERE status = 'running'
     ORDER BY started_at DESC`
  );
}

export async function getLatestFinishedCollectorRun(
  db: Database
): Promise<CollectorRunRow | null> {
  return db.queryFirst<CollectorRunRow>(
    `SELECT * FROM collector_runs
     WHERE status != 'running'
     ORDER BY finished_at DESC
     LIMIT 1`
  );
}

export async function markStaleCollectorRuns(
  db: Database,
  cutoffIso: string
): Promise<void> {
  await db.execute(
    `UPDATE collector_runs SET
      status = 'error',
      error_message = 'stale running collector',
      finished_at = ?
     WHERE status = 'running' AND started_at < ?`,
    cutoffIso,
    cutoffIso
  );
}

export async function listCollectorRuns(
  db: Database,
  options: {
    sourceId?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<CollectorRunRow[]> {
  const limit = options.limit ?? 20;
  const offset = options.offset ?? 0;
  if (options.sourceId) {
    return db.query<CollectorRunRow>(
      `SELECT * FROM collector_runs
       WHERE source_id = ?
       ORDER BY started_at DESC
       LIMIT ? OFFSET ?`,
      options.sourceId,
      limit,
      offset
    );
  }
  return db.query<CollectorRunRow>(
    `SELECT * FROM collector_runs
     ORDER BY started_at DESC
     LIMIT ? OFFSET ?`,
    limit,
    offset
  );
}

export async function countCollectorRuns(
  db: Database,
  sourceId?: string
): Promise<number> {
  if (sourceId) {
    const row = await db.queryFirst<{ count: number }>(
      "SELECT COUNT(*) AS count FROM collector_runs WHERE source_id = ?",
      sourceId
    );
    return row?.count ?? 0;
  }
  const row = await db.queryFirst<{ count: number }>(
    "SELECT COUNT(*) AS count FROM collector_runs"
  );
  return row?.count ?? 0;
}
