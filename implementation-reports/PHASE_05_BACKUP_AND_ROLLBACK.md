# Phase 5 Backup, Restore, and Release Rollback Report

## 1. Local Isolated PostgreSQL Backup & Restore Verification
Executed `NODE_PATH=/tmp/codepulse-linux-deps/node_modules node /tmp/codepulse-backup-restore.mjs` against isolated `embedded-postgres` v19.0:
1. Booted single backend on port `5075` against source cluster (`55439`), ran all 12 migrations (`001`–`012`), registered a synthetic user (`backup@example.com`), and shut down cleanly (`SIGTERM`).
2. Stopped source PostgreSQL cleanly and archived cluster data to `/tmp/codepulse-pg-backup.tar.gz` (`7,497,938` bytes).
3. Extracted archive into a fresh cluster directory and started restored PostgreSQL on port `55440`.
4. **Row Count Verification (Source vs Restored)**:
   - `"user"`: `1` vs `1` (`match: true`)
   - `schema_migrations`: `12` vs `12` (`match: true`)
   - `users`, `goals`, `user_settings`: `0` vs `0` (`match: true`)

*(Note: `pg_dump` / `pg_restore` CLI binaries are not bundled with `embedded-postgres` or installed in the local sandbox; production Neon backups use `pg_dump` below.)*

## 2. Production Neon Backup & Restore Procedure
1. **Logical Backup (Encrypted at Rest)**:
   ```bash
   pg_dump --format=custom --no-owner --no-privileges "$NEON_DIRECT_URL" | gpg --symmetric --cipher-algo AES256 -o codepulse_$(date -u +%Y%m%dT%H%M%SZ).dump.gpg
   ```
2. **Restore Verification (Into Isolated Staging DB First)**:
   ```bash
   gpg --decrypt codepulse_YYYYMMDDTHHMMSSZ.dump.gpg | pg_restore --no-owner --no-privileges --clean --if-exists -d "$STAGING_DATABASE_URL"
   ```
3. **Migration Rollback Policy**:
   - Never drop tables or delete production rows during a rollback.
   - Prefer backward-compatible forward migrations; `012_performance_indexes` only adds `CREATE INDEX IF NOT EXISTS` indexes and can be reverted non-destructively via `DROP INDEX IF EXISTS ...` if ever needed without touching data.

## 3. Application Release Rollback Procedure
- **Vercel Frontend**: Instant rollback to previous production deployment in Vercel Dashboard/CLI (`vercel rollback`).
- **InstaBox Backend**: Re-deploy previous known-good Git tag/commit (`npm ci && npm run build && node dist/server.js`) and verify `GET /health/ready` returns `HTTP 200`.
- **Environment Rollback**: Restore previous `.env` snapshot on InstaBox host and restart single Node process (`SIGTERM` -> start).
