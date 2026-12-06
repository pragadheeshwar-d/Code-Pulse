-- Migration 008: Complete Multi-Platform Problem Catalog & Sync State
-- Extends practice_problems for multi-topic/multi-pattern storage and adds catalog_sync_state & catalog_sync_logs.

ALTER TABLE practice_problems ADD COLUMN topic_tags TEXT; -- JSON array of all topic tags
ALTER TABLE practice_problems ADD COLUMN pattern_slugs TEXT; -- JSON array of all matched DSA pattern slugs
ALTER TABLE practice_problems ADD COLUMN description TEXT;
ALTER TABLE practice_problems ADD COLUMN constraints_json TEXT;
ALTER TABLE practice_problems ADD COLUMN examples_json TEXT;
ALTER TABLE practice_problems ADD COLUMN published_at TEXT;
ALTER TABLE practice_problems ADD COLUMN is_paid_only INTEGER NOT NULL DEFAULT 0;
ALTER TABLE practice_problems ADD COLUMN updated_at TEXT;

CREATE TABLE IF NOT EXISTS catalog_sync_state (
  platform TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'idle', -- 'idle' | 'syncing' | 'completed' | 'partial' | 'failed'
  total_reported_by_platform INTEGER,
  total_indexed INTEGER NOT NULL DEFAULT 0,
  last_cursor TEXT,
  pages_processed INTEGER NOT NULL DEFAULT 0,
  failed_pages INTEGER NOT NULL DEFAULT 0,
  last_synced_at TEXT,
  last_error TEXT,
  limitation_note TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS catalog_sync_logs (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  sync_mode TEXT NOT NULL DEFAULT 'full', -- 'full' | 'incremental'
  status TEXT NOT NULL DEFAULT 'running', -- 'running' | 'completed' | 'partial' | 'failed'
  problems_upserted INTEGER NOT NULL DEFAULT 0,
  new_problems_added INTEGER NOT NULL DEFAULT 0,
  pages_processed INTEGER NOT NULL DEFAULT 0,
  failed_pages INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  error_message TEXT
);

CREATE INDEX IF NOT EXISTS idx_catalog_sync_logs_platform ON catalog_sync_logs(platform, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_practice_problems_title ON practice_problems(title);
