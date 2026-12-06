-- Migration 009: Many-to-Many Problem-Pattern Relationships
-- Ensures every indexed problem can belong to multiple DSA patterns without duplicate problem rows.

CREATE TABLE IF NOT EXISTS problem_patterns (
  id TEXT PRIMARY KEY,
  problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
  pattern_slug TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(problem_id, pattern_slug)
);

CREATE INDEX IF NOT EXISTS idx_problem_patterns_pattern ON problem_patterns(pattern_slug);
CREATE INDEX IF NOT EXISTS idx_problem_patterns_problem ON problem_patterns(problem_id);
