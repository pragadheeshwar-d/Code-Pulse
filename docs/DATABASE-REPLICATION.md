# CodePulse database replication status

## Implemented

The Express backend now initializes three local replication tables:

- `replication_state`: durable sequence and applied-sequence metadata.
- `replication_outbox`: ordered, checksummed events written transactionally with application work through `withReplicatedTransaction`.
- `replication_applied`: idempotency and replay history for received events.

The implementation uses SQLite `BEGIN IMMEDIATE`, unique transaction IDs, source node IDs, leadership epochs, monotonic sequence numbers, schema versions, checksums, and rollback on either application or outbox failure.

## Important coverage boundary

The Express backend runtime writes audited in
`docs/PHASE-2-WRITE-MIGRATION-AUDIT.md` use `withReplicatedTransaction`.
Schema/bootstrap and test-only writes remain intentionally excluded. Cloudflare
Worker/D1 runtime writes are audited separately but are not integrated because
the SQLite-specific helper cannot execute against D1 without a compatible D1
outbox implementation. Production synchronous replication remains disabled.

## Persistent table inventory

The backend schema includes the following application tables:

- `users`, `user_settings`, `platform_accounts`, `verification_challenges`, `verification_audit_events`
- `problems`, `user_problems`, `stat_snapshots`, `activity_records`, `goals`
- `contests`, `contest_results`, `sync_logs`, `platform_topics`
- Better Auth: `user`, `session`, `account`, `verification`
- Practice/catalog: `practice_platforms`, `practice_topics`, `practice_patterns`, `practice_problems`, `practice_collections`, `practice_collection_problems`, `user_practice_progress`, `user_recommendation_history`, `user_learning_preferences`, `catalog_sync_state`, `catalog_sync_logs`, `problem_patterns`, `problem_companies`
- Leaderboards: `leaderboard_scores`, `leaderboard_snapshots`, `leaderboard_follows`, `leaderboard_preferences`
- Profile/settings: `user_education`, `user_social_links`, `user_notification_preferences`, `email_change_requests`
- Institutional: `institutions`, `institution_members`, `professor_profiles`, `batches`, `batch_students`, `assignments`, `assignment_problems`, `assignment_targets`, `assignment_progress`, `audit_logs`, `institution_invites`, `institution_join_requests`, `student_import_jobs`, `student_transfer_history`, `join_code_rate_limits`

## Production requirements still open

- Wrap every persistent write path in a transaction-aware repository boundary.
- Add authenticated replication transport and durable receiver application.
- Add snapshot/backup initialization for a new standby.
- Integrate ownership/fencing validation into backend write admission.
- Add reverse-direction replication after promotion.
- Run rollback, replay, ordering, and failover tests with installed local dependencies.

## Write-path audit — 2026-12-12

The complete function-level matrix is maintained in
`docs/PHASE-2-WRITE-MIGRATION-AUDIT.md`. This document summarizes the
architecture; it is not the coverage denominator.

The audit identified 14 backend source files containing persistent-write-like operations. Several application paths are now integrated; the remaining direct-write inventory is still open.

| Area | Files | Tables / operations | Outbox status |
|---|---|---|---|
| Authentication | `routes/auth.routes.ts`, Better Auth integration | `users`, `user`, `account`, `session`, `user_settings` | Not integrated |
| Profile/API | `routes/api.routes.ts`, `routes/domain.routes.ts` | `users`, `user`, `user_settings`, `platform_accounts` | Not integrated |
| Settings/security | `routes/settings.routes.ts` | profile, education, social links, notifications, email changes, sessions, account deletion | Not integrated |
| Verification | `verification/verification.service.ts` | challenges, audit events, platform accounts | Not integrated |
| Platform lifecycle | `services/platform.service.ts` | platform accounts, challenges, sync-related deletes | Not integrated |
| Synchronization | `services/sync.service.ts`, scheduled jobs | problems, user problems, stats, activity, contests, topics, sync logs | Main sync batch integrated |
| Goals | `services/goal.service.ts` | goals | Create/delete integrated; progress/status paths pending |
| Leaderboards | `services/leaderboard.service.ts` | scores, snapshots, follows, preferences, user profile fields | Not integrated |
| Maintenance | `db/maintenance.ts` | retention deletes from sync logs, snapshots, sessions | Not integrated |
| Initialization/migrations | `db/schema.ts`, `db/database.ts` | schema DDL, seed rows, migrations, indexes | Bootstrap-only; not application replication |

The audit found direct `.run()` calls inside the shared transaction callbacks,
which are expected and are covered by the enclosing boundary. The Express
backend runtime paths are migrated. Worker/D1 runtime paths remain a blocker;
therefore overall Phase 2 is **INCOMPLETE** and no cross-runtime percentage is
reported.

## Synchronization migration

`SyncService.syncPlatform` now uses one replicated transaction for each successful synchronization batch. The atomic batch covers problems, user problems, platform-account state, stat snapshots, activity records, contests, contest results, platform topics, and the successful sync-log update. In-progress, pre-sync state, and failed-sync status are separate replicated transitions because they occur outside the external collection/batch window.

Focused synchronization validation passed through `tests/atcoder.codeforces.test.ts` and `tests/database.concurrency.test.ts`.
