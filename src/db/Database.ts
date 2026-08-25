/**
 * Runtime-agnostic database surface.
 * Local and Cloudflare both bind through this abstraction.
 */
export interface Database {
  query<T = unknown>(sql: string, ...params: unknown[]): Promise<T[]>;
  queryFirst<T = unknown>(sql: string, ...params: unknown[]): Promise<T | null>;
  execute(sql: string, ...params: unknown[]): Promise<{ changes: number }>;
  batch(statements: Array<{ sql: string; params?: unknown[] }>): Promise<void>;
}
