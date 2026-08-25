import type { Database } from "./Database";
import type { SourceStateRow } from "./types";

export async function listSourceStates(
  db: Database
): Promise<SourceStateRow[]> {
  return db.query<SourceStateRow>(
    "SELECT * FROM source_state ORDER BY source_id ASC"
  );
}

export async function getSourceState(
  db: Database,
  sourceId: string
): Promise<SourceStateRow | null> {
  return db.queryFirst<SourceStateRow>(
    "SELECT * FROM source_state WHERE source_id = ?",
    sourceId
  );
}

export async function upsertSourceState(
  db: Database,
  input: {
    sourceId: string;
    lastCursor?: string | null;
    lastSuccessAt?: string | null;
    lastRecordCount?: number;
    lastError?: string | null;
    status?: string;
  }
): Promise<void> {
  const now = new Date().toISOString();
  const existing = await getSourceState(db, input.sourceId);

  if (!existing) {
    await db.execute(
      `INSERT INTO source_state (
        source_id, last_cursor, last_success_at, last_record_count,
        last_error, status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      input.sourceId,
      input.lastCursor ?? null,
      input.lastSuccessAt ?? null,
      input.lastRecordCount ?? 0,
      input.lastError ?? null,
      input.status ?? "healthy",
      now
    );
    return;
  }

  await db.execute(
    `UPDATE source_state SET
      last_cursor = ?,
      last_success_at = ?,
      last_record_count = ?,
      last_error = ?,
      status = ?,
      updated_at = ?
     WHERE source_id = ?`,
    input.lastCursor !== undefined ? input.lastCursor : existing.last_cursor,
    input.lastSuccessAt !== undefined
      ? input.lastSuccessAt
      : existing.last_success_at,
    input.lastRecordCount !== undefined
      ? input.lastRecordCount
      : existing.last_record_count,
    input.lastError !== undefined ? input.lastError : existing.last_error,
    input.status ?? existing.status,
    now,
    input.sourceId
  );
}

export async function markSourceDegraded(
  db: Database,
  sourceId: string,
  errorMessage: string
): Promise<void> {
  await upsertSourceState(db, {
    sourceId,
    lastError: errorMessage,
    status: "degraded",
  });
}
