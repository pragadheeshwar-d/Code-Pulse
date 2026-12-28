# 06 — Database Architecture

## 1. Authoritative Database Strategy
- **Neon PostgreSQL** is the sole authoritative production database.
- Startup (`backend/src/server.ts`) MUST fail-fast if `DATABASE_URL` is missing or `file:`. Remove `sqliteAdapter.connect()` from `backend/src/app.ts` production paths (`F-006`).
- SQLite remains strictly isolated to unit/fixture tests if explicitly selected via test harness.

## 2. Resolving `users` vs. Better Auth `"user"` Duality (`F-005`)

```mermaid
erDiagram
  BA_USER ||--|| APP_USERS : "id = id (1:1 synced via DB trigger / auth hook)"
  BA_USER ||--o{ BA_SESSION : "userId"
  BA_USER ||--o{ BA_ACCOUNT : "userId"
  APP_USERS ||--o{ PLATFORM_ACCOUNTS : "user_id"
  APP_USERS ||--o{ INSTITUTION_MEMBERS : "user_id"
  APP_USERS ||--o{ SYNC_JOBS : "user_id"
  INSTITUTIONS ||--o{ INSTITUTION_MEMBERS : "institution_id"
  INSTITUTIONS ||--o{ COURSES : "institution_id"
  COURSES ||--o{ COURSE_MODULES : "course_id"
  INSTITUTIONS ||--o{ ASSIGNMENTS : "institution_id"
```

- **Resolution**: Add a forward-only PostgreSQL migration with an `AFTER INSERT OR UPDATE` trigger on `"user"` (or Better Auth `databaseHooks`) so `users` is guaranteed to exist atomically for every `"user"` record—eliminating ad-hoc `INSERT INTO users ... ON CONFLICT DO NOTHING` scatter across routes.
- **Schema Drift**: Reconcile `postgres-schema.ts` as the single source of truth; deprecate `database/migrations/*.sql` SQLite-only tables.
- **Rolling Compatibility**: All migrations must be additive/backward-compatible (`ADD COLUMN IF NOT EXISTS`, `CREATE INDEX CONCURRENTLY` or non-blocking) so Server A and Server B can coexist briefly during rolling deploys.
