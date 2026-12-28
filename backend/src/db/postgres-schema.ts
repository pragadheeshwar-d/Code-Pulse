export interface PostgresMigration {
  version: string;
  sql: string;
}

export const POSTGRES_MIGRATIONS: PostgresMigration[] = [
  {
    version: '001_initial_core_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE,
        password_hash TEXT,
        username TEXT UNIQUE,
        headline TEXT,
        image TEXT,
        bio TEXT,
        role TEXT NOT NULL DEFAULT 'student',
        is_public INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "user" (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        "emailVerified" BOOLEAN NOT NULL DEFAULT FALSE,
        image TEXT,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "session" (
        id TEXT PRIMARY KEY,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        token TEXT NOT NULL UNIQUE,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "ipAddress" TEXT,
        "userAgent" TEXT,
        "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS "account" (
        id TEXT PRIMARY KEY,
        "accountId" TEXT NOT NULL,
        "providerId" TEXT NOT NULL,
        "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
        "accessToken" TEXT,
        "refreshToken" TEXT,
        "idToken" TEXT,
        "accessTokenExpiresAt" TIMESTAMPTZ,
        "refreshTokenExpiresAt" TIMESTAMPTZ,
        scope TEXT,
        password TEXT,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "verification" (
        id TEXT PRIMARY KEY,
        identifier TEXT NOT NULL,
        value TEXT NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        "createdAt" TIMESTAMPTZ DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        auto_sync_interval TEXT NOT NULL DEFAULT '12h',
        theme TEXT NOT NULL DEFAULT 'dark',
        notifications_enabled INTEGER NOT NULL DEFAULT 1,
        is_public INTEGER NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS user_notification_preferences (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS user_education (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        institution TEXT NOT NULL,
        degree TEXT,
        field_of_study TEXT,
        start_year INTEGER,
        end_year INTEGER,
        is_current INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS user_social_links (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        label TEXT,
        url TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS platform_accounts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        username TEXT NOT NULL,
        connected INTEGER NOT NULL DEFAULT 1,
        verification_status TEXT DEFAULT 'unverified',
        verified_at TIMESTAMPTZ,
        sync_status TEXT DEFAULT 'idle',
        last_error TEXT,
        last_synced_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, platform)
      );

      CREATE TABLE IF NOT EXISTS goals (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        goal_type TEXT NOT NULL,
        target INTEGER NOT NULL,
        platform TEXT,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS sync_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        status TEXT NOT NULL,
        error_message TEXT,
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS stat_snapshots (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        total_solved INTEGER NOT NULL DEFAULT 0,
        recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS leaderboard_scores (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        total_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS leaderboard_follows (
        id TEXT PRIMARY KEY,
        follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(follower_id, following_id)
      );

      CREATE TABLE IF NOT EXISTS leaderboard_preferences (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        is_opted_in INTEGER NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `
  },
  {
    version: '002_ownership_and_outbox',
    sql: `
      CREATE TABLE IF NOT EXISTS ownership_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        holder_node_id TEXT,
        leadership_epoch BIGINT NOT NULL DEFAULT 0,
        fencing_token_hash TEXT,
        ownership_status TEXT NOT NULL DEFAULT 'unclaimed',
        acquired_at TIMESTAMPTZ,
        last_transfer_at TIMESTAMPTZ,
        lease_expires_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      INSERT INTO ownership_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

      CREATE TABLE IF NOT EXISTS replication_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        next_sequence BIGINT NOT NULL DEFAULT 1,
        applied_sequence BIGINT NOT NULL DEFAULT 0,
        leadership_epoch BIGINT NOT NULL DEFAULT 0,
        schema_version INTEGER NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      INSERT INTO replication_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

      CREATE TABLE IF NOT EXISTS replication_outbox (
        id BIGSERIAL PRIMARY KEY,
        transaction_id TEXT NOT NULL UNIQUE,
        source_node_id TEXT NOT NULL,
        leadership_epoch BIGINT NOT NULL,
        sequence_number BIGINT NOT NULL,
        operation_type TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        payload JSONB NOT NULL,
        payload_checksum TEXT NOT NULL,
        schema_version INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        replication_status TEXT NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        acknowledged_at TIMESTAMPTZ,
        UNIQUE(source_node_id, leadership_epoch, sequence_number)
      );
      CREATE INDEX IF NOT EXISTS idx_pg_outbox_pending ON replication_outbox(replication_status, sequence_number);

      CREATE TABLE IF NOT EXISTS replication_dead_letter (
        id BIGSERIAL PRIMARY KEY,
        transaction_id TEXT NOT NULL UNIQUE,
        entity_type TEXT NOT NULL,
        error_message TEXT NOT NULL,
        failed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `
  },
  {
    version: '003_sync_jobs',
    sql: `
      CREATE TABLE IF NOT EXISTS sync_jobs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        started_at TIMESTAMPTZ,
        completed_at TIMESTAMPTZ,
        attempts INTEGER NOT NULL DEFAULT 0,
        error_message TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_sync_jobs_user_status ON sync_jobs(user_id, status);
      CREATE TABLE IF NOT EXISTS sync_job_platforms (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL REFERENCES sync_jobs(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        started_at TIMESTAMPTZ,
        completed_at TIMESTAMPTZ,
        error_message TEXT,
        UNIQUE(job_id, platform)
      );
    `
  },
  {
    version: '004_complete_application_schema',
    sql: `
      ALTER TABLE stat_snapshots
        ADD COLUMN IF NOT EXISTS easy_solved INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS medium_solved INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS hard_solved INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS rating INTEGER,
        ADD COLUMN IF NOT EXISTS max_rating INTEGER,
        ADD COLUMN IF NOT EXISTS rank_title TEXT,
        ADD COLUMN IF NOT EXISTS global_rank INTEGER,
        ADD COLUMN IF NOT EXISTS country_rank INTEGER,
        ADD COLUMN IF NOT EXISTS reputation INTEGER DEFAULT 0,
        ADD COLUMN IF NOT EXISTS contest_count INTEGER DEFAULT 0,
        ADD COLUMN IF NOT EXISTS streak_days INTEGER DEFAULT 0,
        ADD COLUMN IF NOT EXISTS raw_json TEXT;

      ALTER TABLE leaderboard_scores
        ADD COLUMN IF NOT EXISTS leetcode_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS codechef_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS gfg_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS codeforces_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS atcoder_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS github_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS rank INTEGER,
        ADD COLUMN IF NOT EXISTS percentile DOUBLE PRECISION,
        ADD COLUMN IF NOT EXISTS streak_days INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS total_solved INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS contests_attended INTEGER NOT NULL DEFAULT 0;

      ALTER TABLE user_notification_preferences
        ADD COLUMN IF NOT EXISTS email_digest INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS sync_alerts INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS goal_reminders INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS leaderboard_updates INTEGER NOT NULL DEFAULT 1;

      CREATE TABLE IF NOT EXISTS verification_challenges (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        username TEXT NOT NULL,
        token TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        expires_at TIMESTAMPTZ NOT NULL,
        verified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_verification_challenges_user ON verification_challenges(user_id, platform);

      CREATE TABLE IF NOT EXISTS verification_audit_events (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        username TEXT NOT NULL,
        event_type TEXT NOT NULL,
        details TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS problems (
        id TEXT PRIMARY KEY,
        platform TEXT NOT NULL,
        platform_problem_id TEXT NOT NULL,
        title TEXT NOT NULL,
        slug TEXT,
        difficulty TEXT,
        url TEXT,
        tags TEXT,
        acceptance_rate DOUBLE PRECISION,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(platform, platform_problem_id)
      );

      CREATE TABLE IF NOT EXISTS user_problems (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        problem_id TEXT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'solved',
        solved_at TIMESTAMPTZ,
        language TEXT,
        runtime_ms INTEGER,
        memory_kb INTEGER,
        UNIQUE(user_id, problem_id)
      );

      CREATE TABLE IF NOT EXISTS activity_records (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        activity_date TEXT NOT NULL,
        submission_count INTEGER NOT NULL DEFAULT 0,
        solved_count INTEGER NOT NULL DEFAULT 0,
        UNIQUE(user_id, platform, activity_date)
      );

      CREATE TABLE IF NOT EXISTS contests (
        id TEXT PRIMARY KEY,
        platform TEXT NOT NULL,
        platform_contest_id TEXT NOT NULL,
        title TEXT NOT NULL,
        start_time TIMESTAMPTZ,
        duration_seconds INTEGER,
        url TEXT,
        UNIQUE(platform, platform_contest_id)
      );

      CREATE TABLE IF NOT EXISTS contest_results (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        contest_id TEXT NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
        rank INTEGER,
        score DOUBLE PRECISION,
        problems_solved INTEGER DEFAULT 0,
        rating_before INTEGER,
        rating_after INTEGER,
        rating_change INTEGER,
        participated_at TIMESTAMPTZ,
        UNIQUE(user_id, contest_id)
      );

      CREATE TABLE IF NOT EXISTS platform_topics (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        topic_name TEXT NOT NULL,
        solved_count INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, platform, topic_name)
      );

      CREATE TABLE IF NOT EXISTS leaderboard_snapshots (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        total_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        rank INTEGER,
        recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS email_change_requests (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        new_email TEXT NOT NULL,
        token TEXT NOT NULL UNIQUE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS practice_platforms (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        base_url TEXT
      );

      CREATE TABLE IF NOT EXISTS practice_topics (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT
      );

      CREATE TABLE IF NOT EXISTS practice_patterns (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT
      );

      CREATE TABLE IF NOT EXISTS practice_problems (
        id TEXT PRIMARY KEY,
        platform_id TEXT,
        title TEXT NOT NULL,
        slug TEXT NOT NULL,
        difficulty TEXT,
        url TEXT,
        acceptance_rate DOUBLE PRECISION,
        frequency DOUBLE PRECISION DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS practice_collections (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        description TEXT,
        is_official INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS practice_collection_problems (
        collection_id TEXT NOT NULL REFERENCES practice_collections(id) ON DELETE CASCADE,
        problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
        order_index INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (collection_id, problem_id)
      );

      CREATE TABLE IF NOT EXISTS user_practice_progress (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'todo',
        notes TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, problem_id)
      );

      CREATE TABLE IF NOT EXISTS user_recommendation_history (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
        reason TEXT,
        recommended_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS user_learning_preferences (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        preferred_difficulty TEXT DEFAULT 'medium',
        daily_goal INTEGER DEFAULT 3,
        focus_topics TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS catalog_sync_state (
        platform TEXT PRIMARY KEY,
        last_synced_at TIMESTAMPTZ,
        status TEXT DEFAULT 'idle',
        total_problems INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS catalog_sync_logs (
        id TEXT PRIMARY KEY,
        platform TEXT NOT NULL,
        status TEXT NOT NULL,
        problems_added INTEGER DEFAULT 0,
        error_message TEXT,
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS problem_patterns (
        problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
        pattern_id TEXT NOT NULL REFERENCES practice_patterns(id) ON DELETE CASCADE,
        PRIMARY KEY (problem_id, pattern_id)
      );

      CREATE TABLE IF NOT EXISTS problem_companies (
        problem_id TEXT NOT NULL REFERENCES practice_problems(id) ON DELETE CASCADE,
        company_name TEXT NOT NULL,
        PRIMARY KEY (problem_id, company_name)
      );
    `
  },
  {
    version: '005_verification_and_profile_columns',
    sql: `
      ALTER TABLE platform_accounts
        ADD COLUMN IF NOT EXISTS is_verified INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS profile_url TEXT,
        ADD COLUMN IF NOT EXISTS connection_status TEXT NOT NULL DEFAULT 'connected';

      ALTER TABLE verification_challenges
        ADD COLUMN IF NOT EXISTS token_hash TEXT,
        ADD COLUMN IF NOT EXISTS token_preview TEXT,
        ADD COLUMN IF NOT EXISTS expected_field TEXT,
        ADD COLUMN IF NOT EXISTS instructions TEXT,
        ADD COLUMN IF NOT EXISTS profile_url TEXT,
        ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 5,
        ADD COLUMN IF NOT EXISTS consumed_at TIMESTAMPTZ;

      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS location TEXT,
        ADD COLUMN IF NOT EXISTS website TEXT,
        ADD COLUMN IF NOT EXISTS profession TEXT,
        ADD COLUMN IF NOT EXISTS organization TEXT,
        ADD COLUMN IF NOT EXISTS industry TEXT,
        ADD COLUMN IF NOT EXISTS interests TEXT,
        ADD COLUMN IF NOT EXISTS avatar_url TEXT;
    `
  },
  {
    version: '006_analytics_and_leaderboard_columns',
    sql: `
      ALTER TABLE stat_snapshots
        ADD COLUMN IF NOT EXISTS platform_account_id TEXT,
        ADD COLUMN IF NOT EXISTS rank INTEGER,
        ADD COLUMN IF NOT EXISTS current_streak INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS longest_streak INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS total_submissions INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS active_days INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS highest_rating DOUBLE PRECISION,
        ADD COLUMN IF NOT EXISTS accepted_submissions INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS accuracy DOUBLE PRECISION,
        ADD COLUMN IF NOT EXISTS verdict_distribution TEXT,
        ADD COLUMN IF NOT EXISTS language_distribution TEXT;

      ALTER TABLE activity_records
        ADD COLUMN IF NOT EXISTS problems_solved INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS submissions INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS rating_change DOUBLE PRECISION DEFAULT 0,
        ADD COLUMN IF NOT EXISTS metadata TEXT;

      ALTER TABLE problems
        ADD COLUMN IF NOT EXISTS external_problem_id TEXT,
        ADD COLUMN IF NOT EXISTS topic TEXT;

      ALTER TABLE user_problems
        ADD COLUMN IF NOT EXISTS first_seen_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS metadata TEXT;

      ALTER TABLE contests
        ADD COLUMN IF NOT EXISTS external_contest_id TEXT,
        ADD COLUMN IF NOT EXISTS name TEXT,
        ADD COLUMN IF NOT EXISTS contest_date TEXT;

      ALTER TABLE contest_results
        ADD COLUMN IF NOT EXISTS performance DOUBLE PRECISION,
        ADD COLUMN IF NOT EXISTS recorded_at TIMESTAMPTZ;

      ALTER TABLE platform_topics
        ADD COLUMN IF NOT EXISTS topic TEXT,
        ADD COLUMN IF NOT EXISTS problem_count INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS problems_solved INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS recorded_at TIMESTAMPTZ;
    `
  },
  {
    version: '007_leaderboard_full_columns',
    sql: `
      ALTER TABLE leaderboard_scores
        ADD COLUMN IF NOT EXISTS overall_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS problem_solving_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS contest_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS consistency_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS difficulty_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS improvement_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS verified_problems_count INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS current_streak INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS longest_streak INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS active_days INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS contest_rating_norm DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS monthly_problems_count INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS weekly_problems_count INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS scoring_version TEXT NOT NULL DEFAULT 'v1.0',
        ADD COLUMN IF NOT EXISTS calculated_at TIMESTAMPTZ;

      ALTER TABLE leaderboard_snapshots
        ADD COLUMN IF NOT EXISTS period_type TEXT,
        ADD COLUMN IF NOT EXISTS period_key TEXT,
        ADD COLUMN IF NOT EXISTS score DOUBLE PRECISION NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS previous_rank INTEGER,
        ADD COLUMN IF NOT EXISTS verified_problems_count INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

      CREATE UNIQUE INDEX IF NOT EXISTS idx_pg_lb_snapshots_period_user
        ON leaderboard_snapshots(period_type, period_key, user_id);

      ALTER TABLE leaderboard_follows
        ADD COLUMN IF NOT EXISTS follower_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        ADD COLUMN IF NOT EXISTS followed_user_id TEXT REFERENCES users(id) ON DELETE CASCADE;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_pg_lb_follows_pair
        ON leaderboard_follows(follower_user_id, followed_user_id);

      ALTER TABLE leaderboard_preferences
        ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public',
        ADD COLUMN IF NOT EXISTS show_in_global INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS show_in_college INTEGER NOT NULL DEFAULT 1;

      ALTER TABLE platform_accounts
        ADD COLUMN IF NOT EXISTS highest_rating DOUBLE PRECISION,
        ADD COLUMN IF NOT EXISTS contest_count INTEGER NOT NULL DEFAULT 0;

      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS country TEXT,
        ADD COLUMN IF NOT EXISTS college TEXT,
        ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
    `
  },
  {
    version: '008_settings_full_columns',
    sql: `
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS dob TEXT,
        ADD COLUMN IF NOT EXISTS show_dob INTEGER NOT NULL DEFAULT 0;

      ALTER TABLE user_education
        ALTER COLUMN institution DROP NOT NULL,
        ADD COLUMN IF NOT EXISTS education_level TEXT,
        ADD COLUMN IF NOT EXISTS graduation_year TEXT;

      ALTER TABLE user_social_links
        ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;

      ALTER TABLE user_notification_preferences
        ADD COLUMN IF NOT EXISTS email_daily_reminder INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS email_weekly_report INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS email_streak_milestone INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS email_leaderboard_update INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS email_platform_sync INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS email_product_announcements INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS inapp_daily_reminder INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS inapp_weekly_report INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS inapp_streak_milestone INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS inapp_leaderboard_update INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS inapp_platform_sync INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS inapp_product_announcements INTEGER NOT NULL DEFAULT 1;

      ALTER TABLE email_change_requests
        ALTER COLUMN token DROP NOT NULL,
        ADD COLUMN IF NOT EXISTS current_email TEXT,
        ADD COLUMN IF NOT EXISTS token_hash TEXT UNIQUE,
        ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

      ALTER TABLE user_settings
        ADD COLUMN IF NOT EXISTS show_coding_stats INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS show_activity_history INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS show_social_links INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS show_professional_info INTEGER NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS show_education INTEGER NOT NULL DEFAULT 1;
    `
  },
  {
    version: '009_active_active_sync_leases',
    sql: `
      ALTER TABLE sync_jobs
        ADD COLUMN IF NOT EXISTS worker_node_id TEXT,
        ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS claim_token TEXT,
        ADD COLUMN IF NOT EXISTS claim_generation INTEGER NOT NULL DEFAULT 0;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_jobs_active_user
        ON sync_jobs(user_id)
        WHERE status IN ('queued', 'running');
    `
  },
  {
    version: '010_portals_and_rbac',
    sql: `
      CREATE TABLE IF NOT EXISTS institutions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        code TEXT NOT NULL UNIQUE,
        domain TEXT,
        city TEXT,
        state TEXT,
        country TEXT,
        join_code TEXT,
        join_code_expires_at TIMESTAMPTZ,
        enrollment_mode TEXT NOT NULL DEFAULT 'approval_required',
        verified_email_domains TEXT NOT NULL DEFAULT '[]',
        enrollment_enabled INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS institution_members (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'student',
        employee_id TEXT,
        register_number TEXT,
        department TEXT,
        designation TEXT,
        academic_year TEXT,
        section TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(institution_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS batches (
        id TEXT PRIMARY KEY,
        institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        department TEXT NOT NULL,
        academic_year TEXT NOT NULL,
        section TEXT,
        description TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS batch_students (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
        student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(batch_id, student_id)
      );

      CREATE TABLE IF NOT EXISTS assignments (
        id TEXT PRIMARY KEY,
        institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
        batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        description TEXT,
        due_date TIMESTAMPTZ,
        status TEXT NOT NULL DEFAULT 'draft',
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS assignment_problems (
        id TEXT PRIMARY KEY,
        assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
        problem_id TEXT,
        platform TEXT NOT NULL,
        title TEXT NOT NULL,
        difficulty TEXT,
        url TEXT,
        UNIQUE(assignment_id, platform, title)
      );

      CREATE TABLE IF NOT EXISTS join_requests (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        join_method TEXT NOT NULL DEFAULT 'join_code',
        register_number TEXT,
        department TEXT,
        academic_year TEXT,
        section TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        reviewed_by TEXT,
        review_reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS student_invites (
        id TEXT PRIMARY KEY,
        institution_id TEXT REFERENCES institutions(id) ON DELETE CASCADE,
        email TEXT NOT NULL,
        register_number TEXT,
        department TEXT,
        academic_year TEXT,
        section TEXT,
        batch_id TEXT,
        token TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'pending',
        invited_by TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        institution_id TEXT,
        actor_user_id TEXT,
        action TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        details TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS csv_import_jobs (
        id TEXT PRIMARY KEY,
        institution_id TEXT,
        uploaded_by TEXT,
        filename TEXT NOT NULL,
        total_rows INTEGER NOT NULL DEFAULT 0,
        imported_rows INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'completed',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `
  },
  {
    version: '011_better_auth_indexes',
    sql: `
      CREATE INDEX IF NOT EXISTS "session_userId_idx" ON "session" ("userId");
      CREATE INDEX IF NOT EXISTS "account_userId_idx" ON "account" ("userId");
      CREATE INDEX IF NOT EXISTS "verification_identifier_idx" ON "verification" ("identifier");
    `
  },
  {
    version: '012_performance_indexes',
    sql: `
      CREATE INDEX IF NOT EXISTS idx_platform_accounts_user_status ON platform_accounts(user_id, connection_status, is_verified);
      CREATE INDEX IF NOT EXISTS idx_stat_snapshots_account_recorded ON stat_snapshots(platform_account_id, recorded_at DESC);
      CREATE INDEX IF NOT EXISTS idx_stat_snapshots_user_platform_recorded ON stat_snapshots(user_id, platform, recorded_at DESC);
      CREATE INDEX IF NOT EXISTS idx_activity_records_user_date ON activity_records(user_id, activity_date DESC);
      CREATE INDEX IF NOT EXISTS idx_user_problems_user_solved ON user_problems(user_id, solved_at DESC);
      CREATE INDEX IF NOT EXISTS idx_sync_logs_user_started ON sync_logs(user_id, started_at DESC);
      CREATE INDEX IF NOT EXISTS idx_goals_user_created ON goals(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_leaderboard_scores_total ON leaderboard_scores(total_score DESC);
      CREATE INDEX IF NOT EXISTS idx_contest_results_user ON contest_results(user_id, contest_id);
      CREATE INDEX IF NOT EXISTS idx_platform_topics_user_platform ON platform_topics(user_id, platform);
      CREATE INDEX IF NOT EXISTS idx_sync_jobs_status_lease ON sync_jobs(status, lease_expires_at) WHERE status IN ('pending', 'claimed', 'running');
      CREATE INDEX IF NOT EXISTS idx_institution_members_user_status ON institution_members(user_id, status);
      CREATE INDEX IF NOT EXISTS idx_institution_members_inst_role ON institution_members(institution_id, role, status);
    `
  },
  {
    version: '013_request_idempotency',
    sql: `
      CREATE TABLE IF NOT EXISTS request_idempotency (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        method TEXT NOT NULL,
        path TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        request_hash TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        response_body TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        UNIQUE(user_id, method, path, idempotency_key)
      );
      CREATE INDEX IF NOT EXISTS idx_request_idempotency_expires ON request_idempotency(expires_at);
    `
  },
  {
    version: '014_identity_and_integrity_constraints',
    sql: `
      ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_user_id TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_auth_user_id_unique
        ON users(auth_user_id) WHERE auth_user_id IS NOT NULL;

      -- Safe non-destructive backfill: only link/create domain users where no email collision exists
      INSERT INTO users (id, name, email, password_hash, image, role, auth_user_id, created_at, updated_at)
      SELECT ba.id, COALESCE(NULLIF(TRIM(ba.name), ''), 'CodePulse User'), ba.email, '', ba.image, 'student', ba.id, ba."createdAt", ba."updatedAt"
      FROM "user" ba
      WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = ba.id)
        AND NOT EXISTS (SELECT 1 FROM users u2 WHERE LOWER(u2.email) = LOWER(ba.email));

      UPDATE users u
      SET auth_user_id = ba.id
      FROM "user" ba
      WHERE u.id = ba.id AND u.auth_user_id IS NULL;

      INSERT INTO user_settings (id, user_id, auto_sync_interval, theme, notifications_enabled, updated_at)
      SELECT 'set_' || u.id, u.id, '12h', 'dark', 1, NOW()
      FROM users u
      WHERE NOT EXISTS (SELECT 1 FROM user_settings s WHERE s.user_id = u.id)
      ON CONFLICT (user_id) DO NOTHING;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_join_requests_pending_unique
        ON join_requests(institution_id, user_id) WHERE status = 'pending';

      CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email));
    `
  },
  {
    version: '015_cache_versions_and_retention',
    sql: `
      CREATE TABLE IF NOT EXISTS cache_versions (
        scope_key TEXT PRIMARY KEY,
        version BIGINT NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS weekly_stat_aggregates (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        week_start DATE NOT NULL,
        problems_solved INTEGER NOT NULL DEFAULT 0,
        rating_open INTEGER,
        rating_close INTEGER,
        rating_min INTEGER,
        rating_max INTEGER,
        active_days INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, platform, week_start)
      );

      CREATE INDEX IF NOT EXISTS idx_weekly_stat_aggregates_user_week
        ON weekly_stat_aggregates(user_id, week_start DESC);

      ALTER TABLE stat_snapshots ADD COLUMN IF NOT EXISTS content_hash TEXT;
    `
  },
  {
    version: '016_sync_quotas_and_circuit_breakers',
    sql: `
      ALTER TABLE sync_jobs ADD COLUMN IF NOT EXISTS request_type TEXT NOT NULL DEFAULT 'regular';
      ALTER TABLE sync_jobs ADD COLUMN IF NOT EXISTS triggered_platform TEXT;

      CREATE TABLE IF NOT EXISTS sync_admissions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        job_id TEXT NOT NULL REFERENCES sync_jobs(id) ON DELETE CASCADE,
        request_type TEXT NOT NULL DEFAULT 'regular',
        platform TEXT,
        admitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_sync_admissions_user_type_admitted
        ON sync_admissions(user_id, request_type, admitted_at DESC);

      CREATE TABLE IF NOT EXISTS initial_sync_history (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        last_username TEXT NOT NULL,
        last_initial_sync_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        sync_count INTEGER NOT NULL DEFAULT 1,
        UNIQUE(user_id, platform)
      );

      CREATE TABLE IF NOT EXISTS platform_circuit_breakers (
        platform TEXT PRIMARY KEY,
        state TEXT NOT NULL DEFAULT 'closed',
        failure_count INTEGER NOT NULL DEFAULT 0,
        retry_after_until TIMESTAMPTZ,
        opened_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `
  },
  {
    version: '017_student_portal_onboarding_notifications',
    sql: `
      ALTER TABLE institutions ADD COLUMN IF NOT EXISTS join_code_expires_at TIMESTAMPTZ;
      ALTER TABLE institutions ADD COLUMN IF NOT EXISTS join_code_revoked BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE institutions ADD COLUMN IF NOT EXISTS join_code_max_uses INTEGER;
      ALTER TABLE institutions ADD COLUMN IF NOT EXISTS join_code_used_count INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS user_onboarding (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        current_step TEXT NOT NULL DEFAULT 'profile',
        completed_steps TEXT NOT NULL DEFAULT '[]',
        skipped_institution BOOLEAN NOT NULL DEFAULT FALSE,
        is_completed BOOLEAN NOT NULL DEFAULT FALSE,
        completed_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        link TEXT,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        read_at TIMESTAMPTZ
      );

      CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
        ON notifications(user_id, is_read, created_at DESC);
    `
  },
  {
    version: '018_phase6_courses_evidence_evaluation',
    sql: `
      CREATE TABLE IF NOT EXISTS departments (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        code TEXT NOT NULL,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(institution_id, code)
      );

      CREATE TABLE IF NOT EXISTS sections (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
        batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        academic_year TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(institution_id, name)
      );

      CREATE TABLE IF NOT EXISTS professor_scopes (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        professor_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        scope_type TEXT NOT NULL,
        scope_id TEXT NOT NULL,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(institution_id, professor_user_id, scope_type, scope_id)
      );

      CREATE TABLE IF NOT EXISTS courses (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
        batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        description TEXT,
        audience_type TEXT NOT NULL DEFAULT 'institution',
        audience_id TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        published_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_courses_institution_status ON courses(institution_id, status);

      CREATE TABLE IF NOT EXISTS course_instructors (
        course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'instructor',
        PRIMARY KEY (course_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS course_modules (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT,
        module_type TEXT NOT NULL DEFAULT 'reading',
        sort_order INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'published',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS course_resources (
        id TEXT PRIMARY KEY,
        module_id TEXT NOT NULL REFERENCES course_modules(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        resource_type TEXT NOT NULL DEFAULT 'link',
        url TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS course_enrollments (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'active',
        enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(course_id, student_id)
      );

      ALTER TABLE assignments ADD COLUMN IF NOT EXISTS course_id TEXT REFERENCES courses(id) ON DELETE SET NULL;
      ALTER TABLE assignments ADD COLUMN IF NOT EXISTS start_at TIMESTAMPTZ;
      ALTER TABLE assignments ADD COLUMN IF NOT EXISTS evaluation_method TEXT NOT NULL DEFAULT 'auto_with_manual_fallback';
      ALTER TABLE assignments ADD COLUMN IF NOT EXISTS max_marks INTEGER NOT NULL DEFAULT 100;
      ALTER TABLE assignments ADD COLUMN IF NOT EXISTS policy_version INTEGER NOT NULL DEFAULT 1;

      ALTER TABLE assignment_problems ADD COLUMN IF NOT EXISTS canonical_problem_id TEXT;
      ALTER TABLE assignment_problems ADD COLUMN IF NOT EXISTS marks INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE assignment_problems ADD COLUMN IF NOT EXISTS evidence_supported BOOLEAN NOT NULL DEFAULT TRUE;

      CREATE TABLE IF NOT EXISTS submission_evidence (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL,
        platform_account_id TEXT NOT NULL,
        external_submission_id TEXT NOT NULL,
        canonical_problem_id TEXT NOT NULL,
        submission_verdict TEXT NOT NULL,
        submitted_at TIMESTAMPTZ,
        collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        evidence_source TEXT NOT NULL,
        verification_status TEXT NOT NULL DEFAULT 'verified',
        evidence_version INTEGER NOT NULL DEFAULT 1,
        UNIQUE(platform, platform_account_id, external_submission_id)
      );
      CREATE INDEX IF NOT EXISTS idx_submission_evidence_lookup
        ON submission_evidence(user_id, platform, canonical_problem_id, submission_verdict);

      CREATE TABLE IF NOT EXISTS assignment_evaluations (
        id TEXT PRIMARY KEY,
        assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
        assignment_problem_id TEXT NOT NULL REFERENCES assignment_problems(id) ON DELETE CASCADE,
        student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'NOT_STARTED',
        evaluation_method TEXT NOT NULL DEFAULT 'auto',
        evidence_id TEXT REFERENCES submission_evidence(id) ON DELETE SET NULL,
        marks_awarded INTEGER NOT NULL DEFAULT 0,
        max_marks INTEGER NOT NULL DEFAULT 0,
        feedback TEXT,
        evaluated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        policy_version INTEGER NOT NULL DEFAULT 1,
        submitted_at TIMESTAMPTZ,
        evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(assignment_problem_id, student_id)
      );
      CREATE INDEX IF NOT EXISTS idx_assignment_eval_inst_status
        ON assignment_evaluations(institution_id, status);

      CREATE TABLE IF NOT EXISTS assignment_evaluation_audit (
        id TEXT PRIMARY KEY,
        evaluation_id TEXT REFERENCES assignment_evaluations(id) ON DELETE SET NULL,
        assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
        student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        actor_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        previous_status TEXT,
        new_status TEXT NOT NULL,
        previous_marks INTEGER,
        new_marks INTEGER NOT NULL,
        reason TEXT,
        evaluation_method TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS announcements (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        author_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        audience_type TEXT NOT NULL DEFAULT 'institution',
        audience_id TEXT,
        status TEXT NOT NULL DEFAULT 'draft',
        published_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_announcements_inst_status ON announcements(institution_id, status, created_at DESC);
    `
  },
  {
    version: '019_phase7_super_admin_and_audit',
    sql: `
      ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_reason TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;

      ALTER TABLE institutions ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
      ALTER TABLE institutions ADD COLUMN IF NOT EXISTS suspended_reason TEXT;

      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_role TEXT;
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS reason TEXT;
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS outcome TEXT NOT NULL DEFAULT 'success';

      CREATE TABLE IF NOT EXISTS security_events (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'medium',
        actor_user_id TEXT,
        target_user_id TEXT,
        institution_id TEXT,
        ip_address TEXT,
        details TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_security_events_created ON security_events(created_at DESC);

      CREATE TABLE IF NOT EXISTS platform_configurations (
        config_key TEXT PRIMARY KEY,
        config_value TEXT NOT NULL,
        value_type TEXT NOT NULL DEFAULT 'string',
        description TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        updated_by TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `
  },
  {
    version: '020_phase7_2_super_admin_mfa',
    sql: `
      ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "twoFactorEnabled" BOOLEAN DEFAULT FALSE;

      CREATE TABLE IF NOT EXISTS "twoFactor" (
        id TEXT PRIMARY KEY,
        secret TEXT NOT NULL,
        "backupCodes" TEXT NOT NULL,
        "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
        verified BOOLEAN DEFAULT TRUE,
        "failedVerificationCount" INTEGER DEFAULT 0,
        "lockedUntil" TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS "idx_twoFactor_userId" ON "twoFactor"("userId");
      CREATE INDEX IF NOT EXISTS "idx_twoFactor_secret" ON "twoFactor"(secret);

      CREATE TABLE IF NOT EXISTS session_mfa_assurance (
        session_id TEXT PRIMARY KEY REFERENCES "session"(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
        mfa_verified_at TIMESTAMPTZ,
        reauthenticated_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_session_mfa_user ON session_mfa_assurance(user_id);
    `
  }
];
