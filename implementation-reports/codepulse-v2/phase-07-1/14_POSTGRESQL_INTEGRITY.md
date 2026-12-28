# Phase 7.1 — PostgreSQL Integrity Verification

- **Migrations**: `001` through `019_phase7_super_admin_and_audit` verified on fresh isolated PostgreSQL initialization across backend integration tests (`postgres.integration.e2e.test.ts`) and E2E startup (`[DB] PostgreSQL migrations verified (newly applied: 19)`).
- **Schema & Constraint Fixes**:
  - `sync.service.ts` PostgreSQL contest upsert now populates both `platform_contest_id`/`title` (`NOT NULL`) and `external_contest_id`/`name`/`contest_date` using `ON CONFLICT (platform, platform_contest_id)`.
  - `sync.service.ts` PostgreSQL activity upsert populates both `submission_count`/`solved_count` and `submissions`/`problems_solved` using `ON CONFLICT (user_id, platform, activity_date)`.
