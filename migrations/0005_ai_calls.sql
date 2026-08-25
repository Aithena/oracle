-- Migration: 0005_ai_calls
-- Persist each AI API invocation (tokens, conversation, timing).

CREATE TABLE ai_calls (
  id TEXT PRIMARY KEY,
  article_id TEXT,
  article_title TEXT,
  provider TEXT NOT NULL,
  model TEXT,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  total_tokens INTEGER,
  messages_json TEXT NOT NULL DEFAULT '[]',
  response_text TEXT,
  error_message TEXT,
  process_run_id TEXT,
  http_status INTEGER,
  finish_reason TEXT
);

CREATE INDEX idx_ai_calls_started_at ON ai_calls(started_at DESC);
CREATE INDEX idx_ai_calls_article ON ai_calls(article_id, started_at DESC);
CREATE INDEX idx_ai_calls_status ON ai_calls(status, started_at DESC);
