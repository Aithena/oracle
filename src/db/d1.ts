import type { Database } from "./Database";

/**
 * Cloudflare D1 adapter implementing the shared Database interface.
 */
export class D1DatabaseAdapter implements Database {
  constructor(private readonly d1: D1Database) {}

  async query<T = unknown>(sql: string, ...params: unknown[]): Promise<T[]> {
    const result = await this.d1
      .prepare(sql)
      .bind(...params)
      .all<T>();
    return result.results ?? [];
  }

  async queryFirst<T = unknown>(
    sql: string,
    ...params: unknown[]
  ): Promise<T | null> {
    const row = await this.d1
      .prepare(sql)
      .bind(...params)
      .first<T>();
    return row ?? null;
  }

  async execute(
    sql: string,
    ...params: unknown[]
  ): Promise<{ changes: number }> {
    const result = await this.d1
      .prepare(sql)
      .bind(...params)
      .run();
    return { changes: result.meta.changes ?? 0 };
  }

  async batch(
    statements: Array<{ sql: string; params?: unknown[] }>
  ): Promise<void> {
    const prepared = statements.map((s) =>
      this.d1.prepare(s.sql).bind(...(s.params ?? []))
    );
    await this.d1.batch(prepared);
  }
}
