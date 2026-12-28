# Phase 7.1 — Independent Two-Process Verification

Verified with independent OS child processes sharing an isolated PostgreSQL database (no Phase 8 routing changes):

- **`backend/tests/phase4_sync_engine.test.ts`**: Two independent OS processes enforce shared 6h cooldown, 4/day quota, and stale-worker durable write fencing (`claimGeneration`).
- **`backend/tests/phase7_super_admin.test.ts`**: Two independent OS processes enforce institution suspension on institutional routes while preserving personal student dashboard data.
- **`backend/tests/phase3_closure_suite.test.ts`**: Single-backend process startup, graceful `SIGTERM` shutdown, restart, session persistence, and interrupted sync job recovery.
