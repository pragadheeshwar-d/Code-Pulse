import { getDb } from './database.js';

export function initializeDatabase() {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT,
      password_hash TEXT,
      headline TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      username TEXT NOT NULL,
      profile_url TEXT NOT NULL,
      connection_status TEXT NOT NULL DEFAULT 'connected',
      is_verified INTEGER NOT NULL DEFAULT 0,
      verified_at TEXT,
      last_synced_at TEXT,
      last_error TEXT,
      highest_rating REAL,
      current_rank TEXT,
      max_rank TEXT,
      rating_color TEXT,
      contest_count INTEGER NOT NULL DEFAULT 0,
      accepted_submissions INTEGER NOT NULL DEFAULT 0,
      sync_cursor TEXT,
      last_attempted_sync_at TEXT,
      sync_status TEXT NOT NULL DEFAULT 'idle',
      data_completeness TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, platform)
    );

    CREATE TABLE IF NOT EXISTS verification_challenges (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      username TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      token_preview TEXT NOT NULL,
      expected_field TEXT NOT NULL,
      instructions TEXT NOT NULL,
      profile_url TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      status TEXT NOT NULL DEFAULT 'pending',
      consumed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verification_audit_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      challenge_id TEXT,
      platform TEXT NOT NULL,
      username TEXT NOT NULL,
      outcome TEXT NOT NULL,
      http_status INTEGER,
      request_id TEXT,
      latency_ms INTEGER,
      error_category TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS problems (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      external_problem_id TEXT NOT NULL,
      title TEXT NOT NULL,
      slug TEXT,
      url TEXT,
      difficulty TEXT NOT NULL,
      topic TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(platform, external_problem_id)
    );

    CREATE TABLE IF NOT EXISTS user_problems (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      problem_id TEXT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
      solved_at TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      metadata TEXT,
      UNIQUE(user_id, problem_id)
    );

    CREATE TABLE IF NOT EXISTS stat_snapshots (
      id TEXT PRIMARY KEY,
      platform_account_id TEXT NOT NULL REFERENCES platform_accounts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      total_solved INTEGER NOT NULL DEFAULT 0,
      easy_solved INTEGER NOT NULL DEFAULT 0,
      medium_solved INTEGER NOT NULL DEFAULT 0,
      hard_solved INTEGER NOT NULL DEFAULT 0,
      rating REAL,
      rank INTEGER,
      current_streak INTEGER NOT NULL DEFAULT 0,
      longest_streak INTEGER NOT NULL DEFAULT 0,
      total_submissions INTEGER NOT NULL DEFAULT 0,
      active_days INTEGER NOT NULL DEFAULT 0,
      highest_rating REAL,
      accepted_submissions INTEGER NOT NULL DEFAULT 0,
      contest_count INTEGER NOT NULL DEFAULT 0,
      accuracy REAL,
      verdict_distribution TEXT,
      language_distribution TEXT,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      activity_date TEXT NOT NULL,
      problems_solved INTEGER NOT NULL DEFAULT 0,
      submissions INTEGER NOT NULL DEFAULT 0,
      rating_change REAL DEFAULT 0,
      metadata TEXT,
      UNIQUE(user_id, platform, activity_date)
    );

    CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      goal_type TEXT NOT NULL,
      target REAL NOT NULL,
      platform TEXT,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contests (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      external_contest_id TEXT NOT NULL,
      name TEXT NOT NULL,
      contest_date TEXT NOT NULL,
      url TEXT,
      UNIQUE(platform, external_contest_id)
    );

    CREATE TABLE IF NOT EXISTS contest_results (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contest_id TEXT NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
      rank INTEGER,
      problems_solved INTEGER,
      rating_before REAL,
      rating_after REAL,
      rating_change REAL,
      performance REAL,
      recorded_at TEXT NOT NULL,
      UNIQUE(user_id, contest_id)
    );

    CREATE TABLE IF NOT EXISTS sync_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      records_processed INTEGER DEFAULT 0,
      error_message TEXT
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      auto_sync_interval TEXT DEFAULT '12h',
      theme TEXT DEFAULT 'dark',
      notifications_enabled INTEGER DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_topics (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      topic TEXT NOT NULL,
      problem_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, platform, topic)
    );

    -- Create Indexes for performance
    CREATE INDEX IF NOT EXISTS idx_platform_accounts_user ON platform_accounts(user_id);
    CREATE INDEX IF NOT EXISTS idx_platform_accounts_user_status ON platform_accounts(user_id, connection_status);
    CREATE INDEX IF NOT EXISTS idx_challenges_user_platform ON verification_challenges(user_id, platform);
    CREATE INDEX IF NOT EXISTS idx_challenges_platform_username ON verification_challenges(platform, username);
    CREATE INDEX IF NOT EXISTS idx_challenges_expires ON verification_challenges(expires_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_verified_platform_account ON platform_accounts(platform, username) WHERE is_verified = 1;
    CREATE INDEX IF NOT EXISTS idx_stat_snapshots_platform ON stat_snapshots(platform_account_id, recorded_at);
    CREATE INDEX IF NOT EXISTS idx_stat_snapshots_account_rec ON stat_snapshots(platform_account_id, recorded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_stat_snapshots_user_platform_rec ON stat_snapshots(user_id, platform, recorded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_activity_records_user_date ON activity_records(user_id, activity_date);
    CREATE INDEX IF NOT EXISTS idx_activity_records_user_platform_date ON activity_records(user_id, platform, activity_date DESC);
    CREATE INDEX IF NOT EXISTS idx_problems_platform_external ON problems(platform, external_problem_id);
    CREATE INDEX IF NOT EXISTS idx_user_problems_solved ON user_problems(user_id, solved_at);
    CREATE INDEX IF NOT EXISTS idx_user_problems_user_problem ON user_problems(user_id, problem_id);
    CREATE INDEX IF NOT EXISTS idx_sync_logs_user ON sync_logs(user_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_contest_results_user ON contest_results(user_id);
    CREATE INDEX IF NOT EXISTS idx_platform_topics_user ON platform_topics(user_id, platform);

    -- Better Auth Tables
    CREATE TABLE IF NOT EXISTS "user" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "name" TEXT NOT NULL,
      "email" TEXT NOT NULL UNIQUE,
      "emailVerified" INTEGER NOT NULL DEFAULT 0,
      "image" TEXT,
      "createdAt" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_user_email ON "user"("email");

    CREATE TABLE IF NOT EXISTS "session" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "expiresAt" TEXT NOT NULL,
      "token" TEXT NOT NULL UNIQUE,
      "createdAt" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL,
      "ipAddress" TEXT,
      "userAgent" TEXT,
      "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS "account" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "accountId" TEXT NOT NULL,
      "providerId" TEXT NOT NULL,
      "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
      "accessToken" TEXT,
      "refreshToken" TEXT,
      "idToken" TEXT,
      "accessTokenExpiresAt" TEXT,
      "refreshTokenExpiresAt" TEXT,
      "scope" TEXT,
      "password" TEXT,
      "createdAt" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS "verification" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "identifier" TEXT NOT NULL,
      "value" TEXT NOT NULL,
      "expiresAt" TEXT NOT NULL,
      "createdAt" TEXT,
      "updatedAt" TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_session_token ON "session"(token);
    CREATE INDEX IF NOT EXISTS idx_session_user_id ON "session"(userId);
    CREATE INDEX IF NOT EXISTS idx_account_user_id ON "account"(userId);
    CREATE INDEX IF NOT EXISTS idx_verification_identifier ON "verification"(identifier);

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
      recognition_signals TEXT NOT NULL,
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
      company_tags TEXT,
      source_attribution TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(platform, external_problem_id)
    );

    CREATE TABLE IF NOT EXISTS practice_collections (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      collection_type TEXT NOT NULL,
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
      section_name TEXT,
      step_number INTEGER,
      is_confirmed_asked INTEGER NOT NULL DEFAULT 0,
      UNIQUE(collection_id, problem_id)
    );

    CREATE TABLE IF NOT EXISTS user_practice_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'unsolved',
      source TEXT NOT NULL DEFAULT 'manual',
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
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_learning_preferences (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      preferred_difficulty TEXT NOT NULL DEFAULT 'balanced',
      daily_target INTEGER NOT NULL DEFAULT 2,
      focus_patterns TEXT,
      target_companies TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_practice_problems_platform ON practice_problems(platform);
    CREATE INDEX IF NOT EXISTS idx_practice_problems_pattern ON practice_problems(pattern_slug);
    CREATE INDEX IF NOT EXISTS idx_practice_problems_difficulty ON practice_problems(difficulty);
    CREATE INDEX IF NOT EXISTS idx_practice_problems_topic ON practice_problems(topic);
    CREATE INDEX IF NOT EXISTS idx_practice_collection_probs_col ON practice_collection_problems(collection_id, order_index);
    CREATE INDEX IF NOT EXISTS idx_user_practice_progress_user ON user_practice_progress(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_user_rec_history_user ON user_recommendation_history(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS catalog_sync_state (
      platform TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'idle',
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
      sync_mode TEXT NOT NULL DEFAULT 'full',
      status TEXT NOT NULL DEFAULT 'running',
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
    CREATE INDEX IF NOT EXISTS idx_practice_problems_ext_id ON practice_problems(platform, external_problem_id);
    CREATE INDEX IF NOT EXISTS idx_practice_problems_lower_slug ON practice_problems(LOWER(slug));

    CREATE TABLE IF NOT EXISTS problem_patterns (
      id TEXT PRIMARY KEY,
      problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
      pattern_slug TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(problem_id, pattern_slug)
    );

    CREATE INDEX IF NOT EXISTS idx_problem_patterns_pattern ON problem_patterns(pattern_slug);
    CREATE INDEX IF NOT EXISTS idx_problem_patterns_problem ON problem_patterns(problem_id);

    CREATE TABLE IF NOT EXISTS problem_companies (
      id TEXT PRIMARY KEY,
      problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
      company_slug TEXT NOT NULL,
      company_name TEXT NOT NULL,
      classification TEXT NOT NULL DEFAULT 'recommended',
      confidence TEXT NOT NULL DEFAULT 'curated',
      source_attribution TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(problem_id, company_slug)
    );

    CREATE INDEX IF NOT EXISTS idx_problem_companies_slug ON problem_companies(company_slug);
    CREATE INDEX IF NOT EXISTS idx_problem_companies_problem ON problem_companies(problem_id);
    CREATE INDEX IF NOT EXISTS idx_problem_companies_class ON problem_companies(company_slug, classification);

    CREATE TRIGGER IF NOT EXISTS trigger_sync_better_auth_user_insert
    AFTER INSERT ON "user"
    BEGIN
      INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at)
      VALUES (NEW.id, NEW.name, NEW.email, NEW.createdAt, NEW.updatedAt);

      INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
      VALUES ('set_' || NEW.id, NEW.id, '12h', 'dark', 1, NEW.createdAt);
    END;

    CREATE TRIGGER IF NOT EXISTS trigger_sync_better_auth_user_update
    AFTER UPDATE ON "user"
    BEGIN
      UPDATE users
      SET name = NEW.name,
          email = NEW.email,
          updated_at = NEW.updatedAt
      WHERE id = NEW.id;
    END;
  `);

  // Ensure migrations / schema upgrades
  try {
    const usersInfo = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
    const hasPasswordHash = usersInfo.some(col => col.name === 'password_hash');
    if (!hasPasswordHash) {
      db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT;');
    }
  } catch (e) {
    // Column might already exist
  }

  try {
    const platInfo = db.prepare('PRAGMA table_info(platform_accounts)').all() as Array<{ name: string }>;
    const existingCols = new Set(platInfo.map(col => col.name));
    const platMigrations: Array<[string, string]> = [
      ['is_verified', 'INTEGER NOT NULL DEFAULT 0'],
      ['verified_at', 'TEXT'],
      ['highest_rating', 'REAL'],
      ['current_rank', 'TEXT'],
      ['max_rank', 'TEXT'],
      ['rating_color', 'TEXT'],
      ['contest_count', 'INTEGER NOT NULL DEFAULT 0'],
      ['accepted_submissions', 'INTEGER NOT NULL DEFAULT 0'],
      ['sync_cursor', 'TEXT'],
      ['last_attempted_sync_at', 'TEXT'],
      ['sync_status', "TEXT NOT NULL DEFAULT 'idle'"],
      ['data_completeness', 'TEXT']
    ];
    for (const [col, def] of platMigrations) {
      if (!existingCols.has(col)) {
        db.exec(`ALTER TABLE platform_accounts ADD COLUMN ${col} ${def};`);
      }
    }
  } catch (e) {
    // Columns might already exist
  }

  try {
    const snapInfo = db.prepare('PRAGMA table_info(stat_snapshots)').all() as Array<{ name: string }>;
    const existingSnapCols = new Set(snapInfo.map(col => col.name));
    const snapMigrations: Array<[string, string]> = [
      ['highest_rating', 'REAL'],
      ['accepted_submissions', 'INTEGER NOT NULL DEFAULT 0'],
      ['contest_count', 'INTEGER NOT NULL DEFAULT 0'],
      ['accuracy', 'REAL'],
      ['verdict_distribution', 'TEXT'],
      ['language_distribution', 'TEXT']
    ];
    for (const [col, def] of snapMigrations) {
      if (!existingSnapCols.has(col)) {
        db.exec(`ALTER TABLE stat_snapshots ADD COLUMN ${col} ${def};`);
      }
    }
  } catch (e) {
    // Columns might already exist
  }

  try {
    const contestResInfo = db.prepare('PRAGMA table_info(contest_results)').all() as Array<{ name: string }>;
    if (!contestResInfo.some(col => col.name === 'performance')) {
      db.exec('ALTER TABLE contest_results ADD COLUMN performance REAL;');
    }
  } catch (e) {
    // Column might already exist
  }

  try {
    const vcInfo = db.prepare('PRAGMA table_info(verification_challenges)').all() as Array<{ name: string }>;
    if (!vcInfo.some(col => col.name === 'status')) {
      db.exec("ALTER TABLE verification_challenges ADD COLUMN status TEXT NOT NULL DEFAULT 'pending';");
    }
  } catch (e) {
    // Column might already exist
  }

  try {
    const ppInfo = db.prepare('PRAGMA table_info(practice_problems)').all() as Array<{ name: string }>;
    const existingPpCols = new Set(ppInfo.map(col => col.name));
    const ppMigrations: Array<[string, string]> = [
      ['topic_tags', 'TEXT'],
      ['pattern_slugs', 'TEXT'],
      ['description', 'TEXT'],
      ['constraints_json', 'TEXT'],
      ['examples_json', 'TEXT'],
      ['published_at', 'TEXT'],
      ['is_paid_only', 'INTEGER NOT NULL DEFAULT 0'],
      ['updated_at', 'TEXT']
    ];
    for (const [col, def] of ppMigrations) {
      if (!existingPpCols.has(col)) {
        db.exec(`ALTER TABLE practice_problems ADD COLUMN ${col} ${def};`);
      }
    }
  } catch (e) {
    // Columns might already exist
  }

  try {
    const pcpInfo = db.prepare('PRAGMA table_info(practice_collection_problems)').all() as Array<{ name: string }>;
    const existingPcpCols = new Set(pcpInfo.map(col => col.name));
    if (!existingPcpCols.has('section_name')) {
      db.exec('ALTER TABLE practice_collection_problems ADD COLUMN section_name TEXT;');
    }
    if (!existingPcpCols.has('step_number')) {
      db.exec('ALTER TABLE practice_collection_problems ADD COLUMN step_number INTEGER;');
    }
  } catch (e) {}

  // Ensure default user profile exists
  const user = db.prepare('SELECT id FROM users LIMIT 1').get();
  if (!user) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (id, name, email, headline, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('user_default', 'Developer', '', '', now, now);

    db.prepare(`
      INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('settings_default', 'user_default', '12h', 'dark', 1, now);
  }
}
