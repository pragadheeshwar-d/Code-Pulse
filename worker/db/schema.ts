export async function initializeDatabase(db: D1Database): Promise<void> {
  const statements: string[] = [
    // 1. Users
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      password_hash TEXT,
      headline TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,

    // 2. User Settings
    `CREATE TABLE IF NOT EXISTS user_settings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      auto_sync_interval TEXT DEFAULT '12h',
      theme TEXT DEFAULT 'dark',
      notifications_enabled INTEGER DEFAULT 1,
      updated_at TEXT NOT NULL
    )`,

    // 3. Platform Accounts
    `CREATE TABLE IF NOT EXISTS platform_accounts (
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
    )`,

    // Verification Challenges
    `CREATE TABLE IF NOT EXISTS verification_challenges (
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
    )`,

    `CREATE TABLE IF NOT EXISTS verification_audit_events (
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
    )`,

    // 4. Unified Problem Catalog
    `CREATE TABLE IF NOT EXISTS problems (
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
    )`,

    // 5. User Problem Solves
    `CREATE TABLE IF NOT EXISTS user_problems (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      problem_id TEXT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
      solved_at TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      metadata TEXT,
      UNIQUE(user_id, problem_id)
    )`,

    // 6. Historical Statistics Snapshots
    `CREATE TABLE IF NOT EXISTS stat_snapshots (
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
    )`,

    // 7. Daily Activity Records
    `CREATE TABLE IF NOT EXISTS activity_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      activity_date TEXT NOT NULL,
      problems_solved INTEGER NOT NULL DEFAULT 0,
      submissions INTEGER NOT NULL DEFAULT 0,
      rating_change REAL DEFAULT 0,
      metadata TEXT,
      UNIQUE(user_id, platform, activity_date)
    )`,

    // 8. Goals
    `CREATE TABLE IF NOT EXISTS goals (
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
    )`,

    // 9. Contests
    `CREATE TABLE IF NOT EXISTS contests (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      external_contest_id TEXT NOT NULL,
      name TEXT NOT NULL,
      contest_date TEXT NOT NULL,
      url TEXT,
      UNIQUE(platform, external_contest_id)
    )`,

    // 10. User Contest Participations
    `CREATE TABLE IF NOT EXISTS contest_results (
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
    )`,

    // 11. Sync Audit Logs
    `CREATE TABLE IF NOT EXISTS sync_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      records_processed INTEGER DEFAULT 0,
      error_message TEXT
    )`,

    // 12. Normalized Platform Topic Counts
    `CREATE TABLE IF NOT EXISTS platform_topics (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      topic TEXT NOT NULL,
      problem_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, platform, topic)
    )`,

    // 13. Better Auth Core Tables
    `CREATE TABLE IF NOT EXISTS "user" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "name" TEXT NOT NULL,
      "email" TEXT NOT NULL UNIQUE,
      "emailVerified" INTEGER NOT NULL DEFAULT 0,
      "image" TEXT,
      "createdAt" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS "session" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "expiresAt" TEXT NOT NULL,
      "token" TEXT NOT NULL UNIQUE,
      "createdAt" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL,
      "ipAddress" TEXT,
      "userAgent" TEXT,
      "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
    )`,

    `CREATE TABLE IF NOT EXISTS "account" (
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
    )`,

    `CREATE TABLE IF NOT EXISTS "verification" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "identifier" TEXT NOT NULL,
      "value" TEXT NOT NULL,
      "expiresAt" TEXT NOT NULL,
      "createdAt" TEXT NOT NULL,
      "updatedAt" TEXT NOT NULL
    )`,

    // Performance Indexes
    `CREATE INDEX IF NOT EXISTS idx_platform_accounts_user ON platform_accounts(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_stat_snapshots_platform ON stat_snapshots(platform_account_id, recorded_at)`,
    `CREATE INDEX IF NOT EXISTS idx_activity_records_user_date ON activity_records(user_id, activity_date)`,
    `CREATE INDEX IF NOT EXISTS idx_user_problems_solved ON user_problems(user_id, solved_at)`,
    `CREATE INDEX IF NOT EXISTS idx_sync_logs_user ON sync_logs(user_id, started_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_contest_results_user ON contest_results(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_platform_topics_user ON platform_topics(user_id, platform)`,
    `CREATE INDEX IF NOT EXISTS idx_problems_platform_external ON problems(platform, external_problem_id)`,
    `CREATE INDEX IF NOT EXISTS idx_challenges_user_platform ON verification_challenges(user_id, platform)`,
    `CREATE INDEX IF NOT EXISTS idx_challenges_platform_username ON verification_challenges(platform, username)`,
    `CREATE INDEX IF NOT EXISTS idx_challenges_expires ON verification_challenges(expires_at)`,
    `CREATE INDEX IF NOT EXISTS idx_user_email ON "user"("email")`,
    `CREATE INDEX IF NOT EXISTS idx_session_token ON "session"("token")`,
    `CREATE INDEX IF NOT EXISTS idx_session_user ON "session"("userId")`,
    `CREATE INDEX IF NOT EXISTS idx_account_user ON "account"("userId")`,
    `CREATE INDEX IF NOT EXISTS idx_verification_identifier ON "verification"("identifier")`
  ];

  await db.batch(statements.map(sql => db.prepare(sql)));

  // Safe migration check for existing tables in D1
  const d1AlterStatements = [
    'ALTER TABLE platform_accounts ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE platform_accounts ADD COLUMN verified_at TEXT',
    'ALTER TABLE platform_accounts ADD COLUMN highest_rating REAL',
    'ALTER TABLE platform_accounts ADD COLUMN current_rank TEXT',
    'ALTER TABLE platform_accounts ADD COLUMN max_rank TEXT',
    'ALTER TABLE platform_accounts ADD COLUMN rating_color TEXT',
    'ALTER TABLE platform_accounts ADD COLUMN contest_count INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE platform_accounts ADD COLUMN accepted_submissions INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE platform_accounts ADD COLUMN sync_cursor TEXT',
    'ALTER TABLE platform_accounts ADD COLUMN last_attempted_sync_at TEXT',
    "ALTER TABLE platform_accounts ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'idle'",
    'ALTER TABLE platform_accounts ADD COLUMN data_completeness TEXT',
    'ALTER TABLE stat_snapshots ADD COLUMN highest_rating REAL',
    'ALTER TABLE stat_snapshots ADD COLUMN accepted_submissions INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE stat_snapshots ADD COLUMN contest_count INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE stat_snapshots ADD COLUMN accuracy REAL',
    'ALTER TABLE stat_snapshots ADD COLUMN verdict_distribution TEXT',
    'ALTER TABLE stat_snapshots ADD COLUMN language_distribution TEXT',
    'ALTER TABLE contest_results ADD COLUMN performance REAL',
    "ALTER TABLE verification_challenges ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'"
  ];
  for (const stmt of d1AlterStatements) {
    try {
      await db.prepare(stmt).run();
    } catch {}
  }

  // Triggers executed separately so multi-semicolon trigger bodies don't break statement splitting
  const triggers = [
    `CREATE TRIGGER IF NOT EXISTS trigger_sync_better_auth_user_insert
    AFTER INSERT ON "user"
    BEGIN
      INSERT OR IGNORE INTO users (id, name, email, created_at, updated_at)
      VALUES (NEW.id, NEW.name, NEW.email, NEW.createdAt, NEW.updatedAt);

      INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
      VALUES ('set_' || NEW.id, NEW.id, '12h', 'dark', 1, NEW.createdAt);
    END`,
    `CREATE TRIGGER IF NOT EXISTS trigger_sync_better_auth_user_update
    AFTER UPDATE ON "user"
    BEGIN
      UPDATE users
      SET name = NEW.name,
          email = NEW.email,
          updated_at = NEW.updatedAt
      WHERE id = NEW.id;
    END`
  ];

  for (const trg of triggers) {
    try {
      await db.prepare(trg).run();
    } catch (e) {
      console.warn('[DB Schema] Trigger setup warning:', e);
    }
  }

  // Ensure default user profile exists
  try {
    const existing = await db.prepare('SELECT id FROM users LIMIT 1').first();
    if (!existing) {
      const now = new Date().toISOString();
      await db.batch([
        db.prepare('INSERT OR IGNORE INTO users (id, name, email, headline, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind('user_default', 'Developer', '', '', now, now),
        db.prepare('INSERT OR IGNORE INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind('settings_default', 'user_default', '12h', 'dark', 1, now)
      ]);
    }
  } catch {}
}
