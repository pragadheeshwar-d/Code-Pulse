# CodePulse — SQLite to PostgreSQL Migration Guide

## Tool: `scripts/migrate-sqlite-to-postgres.mjs`
1. Takes a consistent read-only snapshot of the SQLite source using `VACUUM INTO` (never modifies the original SQLite file).
2. Migrates tables in foreign-key order (`users` -> `user` -> `user_settings` -> ... -> `leaderboard_preferences`) using `INSERT ... ON CONFLICT DO NOTHING` for restart-safe idempotency.
3. Compares SQLite source row counts against PostgreSQL target row counts and outputs a per-table SHA-256 checksum & verification report.

## Usage (Requires Authorized `DATABASE_URL`)
```bash
SQLITE_SOURCE_PATH=/data/codepulse/codetrack.sqlite DATABASE_URL=postgres://... node scripts/migrate-sqlite-to-postgres.mjs
```
