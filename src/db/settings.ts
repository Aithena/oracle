import type { Database } from "./Database";

export async function getSetting(
  db: Database,
  key: string
): Promise<string | null> {
  const row = await db.queryFirst<{ value: string }>(
    `SELECT value FROM app_settings WHERE key = ?`,
    key
  );
  return row?.value ?? null;
}

export async function setSetting(
  db: Database,
  key: string,
  value: string
): Promise<void> {
  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_at = excluded.updated_at`,
    key,
    value,
    now
  );
}
