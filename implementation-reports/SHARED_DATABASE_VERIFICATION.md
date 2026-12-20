# Shared Database Verification — CodePulse

- **Authoritative DB**: Shared Neon PostgreSQL (`postgresAdapter`, migrations `001`–`008`).
- **Verified Shared Entities**: Users, Better Auth `"user"`/`"session"`/`"account"`/`"verification"`, `platform_accounts`, `stat_snapshots`, `leaderboard_scores`, `goals`, `user_settings`, `sync_jobs`, `sync_job_platforms`, `ownership_state`.
- **SQLite**: Disabled in `NODE_ENV=production` (`SQLITE_DISABLED_IN_PRODUCTION` in `backend/src/db/database.ts`); retained only for `read-cache.ts` and isolated test fixtures.
