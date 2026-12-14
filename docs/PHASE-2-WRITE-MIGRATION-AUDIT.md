# CodePulse Phase 2 Write-Migration Audit

Audit date: 2026-12-12

This matrix covers runtime persistent mutations found in the Express backend and
the Cloudflare Worker/D1 runtime. Schema initialization, migrations, seed data,
and test fixtures are excluded explicitly. Journal replay remains a later phase.

| File | Function | Caller | Table(s) | Operation | Transaction | Journal event | Test | Status | Reason |
|---|---|---|---|---|---|---|---|---|---|
| `backend/src/routes/auth.routes.ts` | registration handler | `/api/auth/register` | `users`, `user`, `user_settings` | INSERT | `withReplicatedTransaction` | `user-registration` | `auth.system.test.ts` | Migrated | Safe user metadata only |
| `backend/src/routes/auth.routes.ts` | authenticated-user handler | `/api/auth/me` | `user_settings` | INSERT | `withReplicatedTransaction` | `user-settings-defaults` | `auth.system.test.ts` | Migrated | Lazy defaults are journaled |
| `backend/src/routes/api.routes.ts` | profile handler | `/api/profile` | `users`, `user`, `user_settings` | UPDATE | `withReplicatedTransaction` | `profile-and-settings` | `integration.test.ts`, `settings.test.ts` | Migrated | Payload contains field names only |
| `backend/src/routes/api.routes.ts` | profile handler | `/api/profile` read bootstrap | `user_settings` | INSERT | `withReplicatedTransaction` | `user-settings-defaults` | `auth.system.test.ts` | Migrated | Lazy defaults are journaled |
| `backend/src/routes/settings.routes.ts` | `ensureUserSettingsRow` | settings routes | `user_settings` | INSERT | `withReplicatedTransaction` when standalone | `user_settings` | `settings.test.ts` | Migrated | Nested callers intentionally use outer boundary |
| `backend/src/routes/settings.routes.ts` | `ensureNotificationRow` | settings routes | `user_notification_preferences` | INSERT | `withReplicatedTransaction` when standalone | `user_notification_preferences` | `settings.test.ts` | Migrated | Nested callers intentionally use outer boundary |
| `backend/src/routes/settings.routes.ts` | personal settings handler | settings API | `users`, `user` | UPDATE | replicated boundaries | `personal-settings`, `auth-user-profile` | `settings.test.ts` | Migrated | Preserves legacy auth-row fallback |
| `backend/src/routes/settings.routes.ts` | photo handlers | settings API | `users`, `user` | UPDATE | replicated boundaries | `profile-photo`, `auth-user-photo` | focused settings tests | Migrated | Image bytes never journaled |
| `backend/src/routes/settings.routes.ts` | professional settings handler | settings API | `users` | UPDATE | `withReplicatedTransaction` | `professional-settings` | focused settings tests | Migrated | Safe field metadata only |
| `backend/src/routes/settings.routes.ts` | education CRUD handlers | settings API | `user_education` | INSERT/UPDATE/DELETE | `withReplicatedTransaction` | education events | `settings.test.ts` | Migrated | |
| `backend/src/routes/settings.routes.ts` | social-link CRUD handlers | settings API | `user_social_links` | INSERT/UPDATE/DELETE | `withReplicatedTransaction` | social-link events | `settings.test.ts` | Migrated | |
| `backend/src/routes/settings.routes.ts` | notification/visibility handlers | settings API | settings, preferences, users, leaderboard preferences | UPSERT/UPDATE | `withReplicatedTransaction` | preference events | `settings.test.ts` | Migrated | |
| `backend/src/routes/settings.routes.ts` | email/password/session/account handlers | settings API | email, auth, session, account tables | UPDATE/DELETE | `withReplicatedTransaction` | security/email/account events | `settings.test.ts` | Migrated | Secrets and hashes excluded |
| `backend/src/routes/domain.routes.ts` | GitHub connect/disconnect | platform API | `platform_accounts` | UPSERT/DELETE | `withReplicatedTransaction` | GitHub account events | `github.multiuser.test.ts` | Migrated | Public profile metadata only |
| `backend/src/services/platform.service.ts` | connect/update/disconnect | platform API | platform and synchronization tables | UPSERT/DELETE | `withReplicatedTransaction` | platform lifecycle events | platform tests | Migrated | Cleanup is one logical transaction |
| `backend/src/verification/verification.service.ts` | challenge lifecycle | verification API | `verification_challenges`, `platform_accounts` | INSERT/UPDATE/DELETE | `withReplicatedTransaction` | verification challenge/account events | `verification.ownership.test.ts` | Migrated | Tokens are not journaled |
| `backend/src/services/sync.service.ts` | `syncPlatform` | scheduled/manual sync | sync, catalog, stats, contest tables | BULK UPSERT/UPDATE | replicated batch boundary | `platform-sync-batch` and state events | sync/concurrency tests | Migrated | External collection occurs outside DB transaction |
| `backend/src/services/goal.service.ts` | create/delete | goals API | `goals` | INSERT/DELETE | `withReplicatedTransaction` | goal events | `integration.test.ts` | Migrated | No separate update/progress writer exists |
| `backend/src/services/leaderboard.service.ts` | `recalculateUserScore` | refresh/bootstrap | `leaderboard_scores` | UPSERT | `withReplicatedTransaction` | `leaderboard-score` | `leaderboard.test.ts` | Migrated | |
| `backend/src/services/leaderboard.service.ts` | `recalculateAll` | refresh/job | scores and snapshots | BULK UPSERT | one replicated batch | `leaderboard-recalculation` | `leaderboard.test.ts` | Migrated | Score and snapshot writes share a boundary |
| `backend/src/services/leaderboard.service.ts` | follow/unfollow | leaderboard API | `leaderboard_follows` | INSERT/DELETE | `withReplicatedTransaction` | `leaderboard-follow` | `leaderboard.test.ts` | Migrated | |
| `backend/src/services/leaderboard.service.ts` | updatePreferences | leaderboard API | `users`, `leaderboard_preferences` | UPDATE/UPSERT | `withReplicatedTransaction` | `leaderboard-preferences` | `leaderboard.test.ts` | Migrated | |
| `backend/src/db/maintenance.ts` | `runDatabaseMaintenance` | scheduled job | `sync_logs`, `stat_snapshots`, `session` | DELETE | separate replicated cleanup boundaries | maintenance events | `maintenance.execution.test.ts` | Migrated | PRAGMA optimize is schema/query maintenance, not journaled |
| `backend/src/db/schema.ts` | initialization/migrations/seeds | process bootstrap | all schema tables | DDL/seed | bootstrap | excluded | schema setup in every suite | Excluded | Bootstrap/schema writes are not runtime application mutations |
| `backend/tests/*` | fixtures | tests | application tables | INSERT/UPDATE/DELETE | test setup | excluded | test suites | Excluded | Test-only writes |
| `worker/src/**`, `worker/services/**` | D1 runtime services | Worker routes/jobs | institutional, practice, verification, sync, leaderboard tables | INSERT/UPDATE/DELETE | D1-native direct writes | none | Worker tests unavailable in backend suite | Blocked | SQLite `withReplicatedTransaction` cannot run in D1; requires a compatible shared D1 outbox design |

## Coverage status

The Express backend runtime denominator is audited and its eligible writes are
integrated with the shared helper. The repository-wide Phase 2 denominator is
not fully migratable because Worker/D1 runtime writes use a different database
and transaction API. Therefore the overall result is:

**PHASE 2: INCOMPLETE**

Application-write coverage is not reported as a percentage because the complete
cross-runtime denominator cannot be represented by the SQLite helper alone.
Journal replay coverage is **NOT IMPLEMENTED**; the receiver and deterministic
replay engine belong to Phase 3.

## Security audit

The migrated payloads contain identifiers, operation names, field names, safe
counts, and public platform metadata only. Passwords, password hashes, session
tokens, verification tokens, API keys, access tokens, and private credentials
are excluded.
