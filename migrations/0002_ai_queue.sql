-- Phase: AI queue control fields on articles

ALTER TABLE articles ADD COLUMN ai_priority INTEGER NOT NULL DEFAULT 0;
ALTER TABLE articles ADD COLUMN ai_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE articles ADD COLUMN ai_max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE articles ADD COLUMN ai_last_error TEXT;
ALTER TABLE articles ADD COLUMN ai_queued_at TEXT;

CREATE INDEX idx_articles_ai_queue
ON articles(ai_status, ai_priority DESC, collected_at ASC);
