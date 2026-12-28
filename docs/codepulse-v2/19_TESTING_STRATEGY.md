# 19 — Testing and Verification Strategy

## 1. Test Layers & Exit Criteria
- **Unit Tests**: Auth, RBAC, institution code validation, course/assignment evaluation, sync cooldown/quota, L2 cache TTL/LRU, collector normalization, job state transitions.
- **Integration Tests (Isolated `embedded-postgres`)**: Migrations `001`–`014+`, `"user"`/`users` sync, enrollment, cross-institution isolation, idempotency, cache invalidation.
- **Two-Server Tests**: Two backend processes against one isolated `embedded-postgres` verifying shared sessions, sync job deduplication, planned alternation drain, unexpected failover, stale worker fencing, and zero unhandled rejections (`exit 0`).
- **Browser E2E**: Full flows across Student, Professor, and Super Admin portals (registration, login, Google OAuth on staging, platform connect, manual sync, enrollment, courses, assignments, desktop + mobile).
- **Test Isolation**: Never load `.env` production secrets (`BREVO_API_KEY`, `DATABASE_URL`) in `NODE_ENV=test`; mock external HTTP/email; require `exit 0` and 0 unhandled rejections.

## 2. Classification of the 33 Excluded Backend Tests (`backend/vitest.config.ts`)

| Excluded Test File (Count) | Classification | Rationale in CodePulse V2 |
|---|---|---|
| `active_active_v2.test.ts` (4) | **Rewrite** | Update from 3-server active-active to 2-server active-standby alternation + approved router |
| `two_process_shared_pg.test.ts` (1), `two_server_sync.e2e.test.ts` (1) | **Restore / Update** | Directly validates 2-server shared PG & sync lease recovery |
| `primaryDiscovery.test.ts` (7) | **Retire** (if Router Option A/B) | Replaced by server-side API router |
| `alternation-and-hardening.test.ts` (5), `distributed_ownership.e2e.test.ts` (1), `failover.readiness.test.ts` (4), `instabox.database.test.ts` (3) | **Retire** | Tested obsolete `AlternationController`, `ownership_state`, and Turso/SQLite standby |
| `replication.*.test.ts` (6), `snapshot.recovery.test.ts` (1) | **Retire** | SQLite-to-SQLite replication permanently superseded by shared Neon PostgreSQL |
