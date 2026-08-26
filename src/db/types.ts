export type ArticleAiStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | "skipped"
  | "dismissed";

export type AiPriority = -10 | 0 | 10;

export interface ArticleRow {
  id: string;
  source: string;
  source_document_id: string | null;
  title: string;
  url: string;
  published_at: string;
  collected_at: string;
  language: string | null;
  summary: string | null;
  key_points: string | null;
  keywords: string | null;
  entities: string | null;
  category: string | null;
  importance: number | null;
  content: string | null;
  content_hash: string;
  ai_status: ArticleAiStatus;
  ai_priority: number;
  ai_attempts: number;
  ai_max_attempts: number;
  ai_last_error: string | null;
  ai_queued_at: string | null;
  title_zh: string | null;
  created_at: string;
  updated_at: string;
  pre_score?: number | null;
  filter_reason?: string | null;
}

export interface SourceStateRow {
  source_id: string;
  last_cursor: string | null;
  last_success_at: string | null;
  last_record_count: number;
  last_error: string | null;
  status: string;
  updated_at: string;
}

export interface AiCallRow {
  id: string;
  article_id: string | null;
  article_title: string | null;
  provider: string;
  model: string | null;
  status: string;
  started_at: string;
  finished_at: string;
  duration_ms: number;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  total_tokens: number | null;
  messages_json: string;
  response_text: string | null;
  error_message: string | null;
  process_run_id: string | null;
  http_status: number | null;
  finish_reason: string | null;
}

export interface CollectorRunRow {
  id: string;
  source_id: string;
  started_at: string;
  finished_at: string;
  fetched: number;
  normalized: number;
  duplicates: number;
  filtered: number;
  saved: number;
  ai_pending: number;
  errors: number;
  duration_ms: number;
  cursor_before: string | null;
  cursor_after: string | null;
  status: string;
  error_message: string | null;
}
