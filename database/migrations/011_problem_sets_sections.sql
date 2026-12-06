-- Migration 011: Problem Set Sections & Step Ordering
ALTER TABLE practice_collection_problems ADD COLUMN section_name TEXT;
ALTER TABLE practice_collection_problems ADD COLUMN step_number INTEGER;
CREATE INDEX IF NOT EXISTS idx_practice_col_probs_step ON practice_collection_problems(collection_id, step_number, order_index);
