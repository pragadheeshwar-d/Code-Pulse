-- Migration 005: AtCoder + Enhanced Codeforces Integration Extensions
-- Adds rating/rank/contest/sync cursor/completeness metadata to platform_accounts,
-- stat_snapshots, and contest_results.

-- 1. Extend platform_accounts
ALTER TABLE platform_accounts ADD COLUMN highest_rating REAL;
ALTER TABLE platform_accounts ADD COLUMN current_rank TEXT;
ALTER TABLE platform_accounts ADD COLUMN max_rank TEXT;
ALTER TABLE platform_accounts ADD COLUMN rating_color TEXT;
ALTER TABLE platform_accounts ADD COLUMN contest_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE platform_accounts ADD COLUMN accepted_submissions INTEGER NOT NULL DEFAULT 0;
ALTER TABLE platform_accounts ADD COLUMN sync_cursor TEXT;
ALTER TABLE platform_accounts ADD COLUMN last_attempted_sync_at TEXT;
ALTER TABLE platform_accounts ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'idle';
ALTER TABLE platform_accounts ADD COLUMN data_completeness TEXT;

-- 2. Extend stat_snapshots
ALTER TABLE stat_snapshots ADD COLUMN highest_rating REAL;
ALTER TABLE stat_snapshots ADD COLUMN accepted_submissions INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stat_snapshots ADD COLUMN contest_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stat_snapshots ADD COLUMN accuracy REAL;
ALTER TABLE stat_snapshots ADD COLUMN verdict_distribution TEXT;
ALTER TABLE stat_snapshots ADD COLUMN language_distribution TEXT;

-- 3. Extend contest_results (AtCoder contest performance)
ALTER TABLE contest_results ADD COLUMN performance REAL;
