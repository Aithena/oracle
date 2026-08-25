-- Migration: 0001_init
-- Phase 1: articles + source_state (+ events placeholder for future)

CREATE TABLE articles (
  id TEXT PRIMARY KEY,

  source TEXT NOT NULL,
  source_document_id TEXT,

  title TEXT NOT NULL,
  url TEXT NOT NULL,

  published_at TEXT NOT NULL,
  collected_at TEXT NOT NULL,

  language TEXT,

  summary TEXT,
  key_points TEXT,
  keywords TEXT,
  entities TEXT,

  category TEXT,

  importance REAL,

  content_hash TEXT NOT NULL,

  ai_status TEXT NOT NULL DEFAULT 'pending',

  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_articles_published_at ON articles(published_at);
CREATE INDEX idx_articles_category ON articles(category);
CREATE INDEX idx_articles_importance ON articles(importance);
CREATE INDEX idx_articles_content_hash ON articles(content_hash);
CREATE INDEX idx_articles_ai_status ON articles(ai_status);
CREATE UNIQUE INDEX idx_articles_url ON articles(url);

CREATE TABLE source_state (
  source_id TEXT PRIMARY KEY,

  last_cursor TEXT,

  last_success_at TEXT,

  last_record_count INTEGER NOT NULL DEFAULT 0,

  last_error TEXT,

  status TEXT NOT NULL DEFAULT 'healthy',

  updated_at TEXT NOT NULL
);

-- Reserved for V0.3+ event clustering; unused in V0.1 pipeline.
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  title TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
