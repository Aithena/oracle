-- Migration: 0004_collector_runs
-- Persist each collector pull so the dashboard can show fetch history.

CREATE TABLE collector_runs (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  fetched INTEGER NOT NULL DEFAULT 0,
  normalized INTEGER NOT NULL DEFAULT 0,
  duplicates INTEGER NOT NULL DEFAULT 0,
  filtered INTEGER NOT NULL DEFAULT 0,
  saved INTEGER NOT NULL DEFAULT 0,
  ai_pending INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  cursor_before TEXT,
  cursor_after TEXT,
  status TEXT NOT NULL,
  error_message TEXT
);

CREATE INDEX idx_collector_runs_started_at ON collector_runs(started_at DESC);
CREATE INDEX idx_collector_runs_source ON collector_runs(source_id, started_at DESC);
