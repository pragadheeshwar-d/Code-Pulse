-- Migration 012: Professor Role & Institutional Management
-- Adds role-based access control, institutions, batches, assignments, and audit logging.

-- 1. Extend users with role & institutional academic metadata
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'student';
ALTER TABLE users ADD COLUMN register_number TEXT;
ALTER TABLE users ADD COLUMN department TEXT;
ALTER TABLE users ADD COLUMN academic_year TEXT;
ALTER TABLE users ADD COLUMN section TEXT;
ALTER TABLE users ADD COLUMN last_active_at TEXT;

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_register_number ON users(register_number);

-- 2. Institutions
CREATE TABLE IF NOT EXISTS institutions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  domain TEXT,
  city TEXT,
  state TEXT,
  country TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_institutions_status ON institutions(status);
CREATE INDEX IF NOT EXISTS idx_institutions_code ON institutions(code);

-- 3. Institution Members (links existing users to institutions with a role)
CREATE TABLE IF NOT EXISTS institution_members (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'student',
  status TEXT NOT NULL DEFAULT 'active',
  joined_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(institution_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_inst_members_inst_role_status ON institution_members(institution_id, role, status);
CREATE INDEX IF NOT EXISTS idx_inst_members_user ON institution_members(user_id);

-- 4. Professor Profiles
CREATE TABLE IF NOT EXISTS professor_profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  employee_id TEXT,
  department TEXT,
  designation TEXT,
  phone TEXT,
  bio TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_professor_profiles_inst ON professor_profiles(institution_id);

-- 5. Batches
CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  section TEXT,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(institution_id, name)
);

CREATE INDEX IF NOT EXISTS idx_batches_inst_status ON batches(institution_id, status);
CREATE INDEX IF NOT EXISTS idx_batches_dept_year ON batches(institution_id, department, academic_year);

-- 6. Batch Students (many-to-many without duplicating student accounts)
CREATE TABLE IF NOT EXISTS batch_students (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  added_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  added_at TEXT NOT NULL,
  UNIQUE(batch_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_batch_students_batch ON batch_students(batch_id);
CREATE INDEX IF NOT EXISTS idx_batch_students_student ON batch_students(student_id);
CREATE INDEX IF NOT EXISTS idx_batch_students_inst ON batch_students(institution_id);

-- 7. Assignments
CREATE TABLE IF NOT EXISTS assignments (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  instructions TEXT,
  platform TEXT NOT NULL,
  difficulty TEXT,
  is_mandatory INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft',
  start_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_assignments_inst_status ON assignments(institution_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_assignments_creator ON assignments(created_by);

-- 8. Assignment Problems
CREATE TABLE IF NOT EXISTS assignment_problems (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  external_problem_id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT,
  difficulty TEXT NOT NULL,
  topic TEXT,
  practice_problem_id TEXT REFERENCES practice_problems(id) ON DELETE SET NULL,
  catalog_problem_id TEXT REFERENCES problems(id) ON DELETE SET NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(assignment_id, platform, external_problem_id)
);

CREATE INDEX IF NOT EXISTS idx_assignment_problems_assignment ON assignment_problems(assignment_id, order_index);

-- 9. Assignment Targets (batches or individual students)
CREATE TABLE IF NOT EXISTS assignment_targets (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,
  batch_id TEXT REFERENCES batches(id) ON DELETE CASCADE,
  student_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_assignment_targets_assignment ON assignment_targets(assignment_id);
CREATE INDEX IF NOT EXISTS idx_assignment_targets_batch ON assignment_targets(batch_id);
CREATE INDEX IF NOT EXISTS idx_assignment_targets_student ON assignment_targets(student_id);

-- 10. Assignment Progress (kept strictly separate from original coding stats)
CREATE TABLE IF NOT EXISTS assignment_progress (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'not_started',
  solved_problems_count INTEGER NOT NULL DEFAULT 0,
  total_problems_count INTEGER NOT NULL DEFAULT 0,
  solved_problem_ids TEXT,
  started_at TEXT,
  completed_at TEXT,
  last_verified_at TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(assignment_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_assignment_progress_assignment ON assignment_progress(assignment_id, status);
CREATE INDEX IF NOT EXISTS idx_assignment_progress_student ON assignment_progress(student_id, status);

-- 11. Administrative Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_role TEXT NOT NULL,
  institution_id TEXT REFERENCES institutions(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  details TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_inst_created ON audit_logs(institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id, created_at DESC);
