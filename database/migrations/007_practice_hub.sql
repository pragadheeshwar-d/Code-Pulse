-- Migration 007: Smart Practice Hub
-- Adds Practice Hub catalog, DSA patterns, collections, user progress, recommendation history, and preferences.

CREATE TABLE IF NOT EXISTS practice_platforms (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  is_sync_supported INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS practice_topics (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS practice_patterns (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  explanation TEXT NOT NULL,
  when_to_use TEXT NOT NULL,
  recognition_signals TEXT NOT NULL, -- JSON array
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS practice_problems (
  id TEXT PRIMARY KEY,
  canonical_key TEXT UNIQUE NOT NULL,
  platform TEXT NOT NULL,
  external_problem_id TEXT NOT NULL,
  title TEXT NOT NULL,
  slug TEXT,
  url TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  topic TEXT NOT NULL,
  pattern_slug TEXT NOT NULL,
  company_tags TEXT, -- JSON array
  source_attribution TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(platform, external_problem_id)
);

CREATE TABLE IF NOT EXISTS practice_collections (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  collection_type TEXT NOT NULL, -- 'problem_set' | 'interview'
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  duration_days INTEGER,
  source_name TEXT,
  source_url TEXT,
  coverage_note TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS practice_collection_problems (
  id TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES practice_collections(id) ON DELETE CASCADE,
  problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL DEFAULT 0,
  day_number INTEGER,
  is_confirmed_asked INTEGER NOT NULL DEFAULT 0,
  UNIQUE(collection_id, problem_id)
);

CREATE TABLE IF NOT EXISTS user_practice_progress (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'unsolved', -- 'unsolved' | 'attempted' | 'solved' | 'revision'
  source TEXT NOT NULL DEFAULT 'manual', -- 'synced' | 'manual'
  notes TEXT,
  last_practiced_at TEXT,
  solved_at TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, problem_id)
);

CREATE TABLE IF NOT EXISTS user_recommendation_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  reason TEXT NOT NULL,
  score REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'dismissed' | 'completed'
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_learning_preferences (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  preferred_difficulty TEXT NOT NULL DEFAULT 'balanced',
  daily_target INTEGER NOT NULL DEFAULT 2,
  focus_patterns TEXT, -- JSON array
  target_companies TEXT, -- JSON array
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_practice_problems_platform ON practice_problems(platform);
CREATE INDEX IF NOT EXISTS idx_practice_problems_pattern ON practice_problems(pattern_slug);
CREATE INDEX IF NOT EXISTS idx_practice_problems_difficulty ON practice_problems(difficulty);
CREATE INDEX IF NOT EXISTS idx_practice_problems_topic ON practice_problems(topic);
CREATE INDEX IF NOT EXISTS idx_practice_collection_probs_col ON practice_collection_problems(collection_id, order_index);
CREATE INDEX IF NOT EXISTS idx_user_practice_progress_user ON user_practice_progress(user_id, status);
CREATE INDEX IF NOT EXISTS idx_user_rec_history_user ON user_recommendation_history(user_id, created_at DESC);
