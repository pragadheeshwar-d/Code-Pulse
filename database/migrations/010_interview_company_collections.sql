-- Migration 010: Many-to-Many Problem-Company Associations with Source Attribution & Classification
CREATE TABLE IF NOT EXISTS problem_companies (
  id TEXT PRIMARY KEY,
  problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
  company_slug TEXT NOT NULL,
  company_name TEXT NOT NULL,
  classification TEXT NOT NULL DEFAULT 'recommended', -- 'verified' | 'frequently_reported' | 'recommended' | 'general_dsa'
  confidence TEXT NOT NULL DEFAULT 'curated', -- 'high' | 'medium' | 'curated'
  source_attribution TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(problem_id, company_slug)
);

CREATE INDEX IF NOT EXISTS idx_problem_companies_slug ON problem_companies(company_slug);
CREATE INDEX IF NOT EXISTS idx_problem_companies_problem ON problem_companies(problem_id);
CREATE INDEX IF NOT EXISTS idx_problem_companies_class ON problem_companies(company_slug, classification);
