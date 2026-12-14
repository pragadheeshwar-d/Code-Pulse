-- Migration 013: Institutional Management & Enrollment System Upgrade
-- Adds self-service join codes, verified email domains, join requests, invitations, CSV import jobs, transfer history, and rate limiting.

-- 1. Extend institutions with enrollment & join code configuration
ALTER TABLE institutions ADD COLUMN slug TEXT;
ALTER TABLE institutions ADD COLUMN join_code_hash TEXT;
ALTER TABLE institutions ADD COLUMN join_code_hint TEXT;
ALTER TABLE institutions ADD COLUMN join_code_expires_at TEXT;
ALTER TABLE institutions ADD COLUMN verified_email_domains TEXT;
ALTER TABLE institutions ADD COLUMN enrollment_mode TEXT NOT NULL DEFAULT 'approval_required';
ALTER TABLE institutions ADD COLUMN enrollment_enabled INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_institutions_join_code_hash ON institutions(join_code_hash);
CREATE INDEX IF NOT EXISTS idx_institutions_slug ON institutions(slug);

-- 2. Extend institution_members with institutional academic snapshot & leave tracking
ALTER TABLE institution_members ADD COLUMN register_number TEXT;
ALTER TABLE institution_members ADD COLUMN department TEXT;
ALTER TABLE institution_members ADD COLUMN academic_year TEXT;
ALTER TABLE institution_members ADD COLUMN section TEXT;
ALTER TABLE institution_members ADD COLUMN left_at TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_inst_members_unique_regno
  ON institution_members(institution_id, LOWER(register_number))
  WHERE register_number IS NOT NULL AND register_number != '' AND status = 'active';

-- 3. Institution Invites (for unregistered users invited by Professors/Admins)
CREATE TABLE IF NOT EXISTS institution_invites (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  invite_token_hash TEXT NOT NULL UNIQUE,
  register_number TEXT,
  department TEXT,
  academic_year TEXT,
  section TEXT,
  batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  expires_at TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accepted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  accepted_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inst_invites_inst_status ON institution_invites(institution_id, status);
CREATE INDEX IF NOT EXISTS idx_inst_invites_email ON institution_invites(LOWER(email), status);
CREATE INDEX IF NOT EXISTS idx_inst_invites_token ON institution_invites(invite_token_hash);

-- 4. Institution Join Requests (approval workflow)
CREATE TABLE IF NOT EXISTS institution_join_requests (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  join_method TEXT NOT NULL DEFAULT 'join_code',
  register_number TEXT,
  department TEXT,
  academic_year TEXT,
  section TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  rejection_reason TEXT,
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_join_requests_inst_status ON institution_join_requests(institution_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_join_requests_user_status ON institution_join_requests(user_id, status);

-- 5. Bulk CSV Student Import Jobs
CREATE TABLE IF NOT EXISTS student_import_jobs (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename TEXT,
  total_rows INTEGER NOT NULL DEFAULT 0,
  success_count INTEGER NOT NULL DEFAULT 0,
  already_enrolled_count INTEGER NOT NULL DEFAULT 0,
  unregistered_count INTEGER NOT NULL DEFAULT 0,
  failure_count INTEGER NOT NULL DEFAULT 0,
  errors_json TEXT,
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_import_jobs_inst ON student_import_jobs(institution_id, created_at DESC);

-- 6. Student Transfer History (preserves historical records across department/batch/institution changes)
CREATE TABLE IF NOT EXISTS student_transfer_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_institution_id TEXT REFERENCES institutions(id) ON DELETE SET NULL,
  to_institution_id TEXT REFERENCES institutions(id) ON DELETE SET NULL,
  from_department TEXT,
  to_department TEXT,
  from_year TEXT,
  to_year TEXT,
  from_section TEXT,
  to_section TEXT,
  from_batch_id TEXT,
  to_batch_id TEXT,
  initiated_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transfer_history_user ON student_transfer_history(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transfer_history_inst ON student_transfer_history(to_institution_id, created_at DESC);

-- 7. Join Code Rate Limits
CREATE TABLE IF NOT EXISTS join_code_rate_limits (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_start TEXT NOT NULL,
  locked_until TEXT
);
