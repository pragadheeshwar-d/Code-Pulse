# Data Migration Plan — CodePulse

## 1. Authoritative Data Sources
- **Authentication (`user`, `session`, `account`, `verification`)**: Neon PostgreSQL (`auth.ts` already targets `postgresAdapter` when `DATABASE_URL` is set).
- **Application Data (`users`, `platform_accounts`, `goals`, `sync_logs`, `stat_snapshots`, `leaderboard_scores`, `user_settings`, etc.)**: Currently split between SQLite (`codetrack.sqlite`) and Neon PostgreSQL (`001`–`008`).

## 2. Migration Strategy (Phased Cutover)
1. **Backup**: Snapshot `codetrack.sqlite` (`npm run backup:sqlite`) and take a Neon branch/snapshot.
2. **Schema**: Run `postgresAdapter.runMigrations()` (`001`–`008`) on Neon.
3. **Extract & Transform**: Export SQLite tables, normalize booleans (`0/1 -> false/true`), timestamps (`ISO-8601 -> TIMESTAMPTZ`), and JSON columns.
4. **Deduplicate & Validate**: Check `users.email`, `platform_accounts(user_id, platform)` uniqueness, and foreign keys.
5. **Import & Reconcile**: Import into Neon in dependency order (`users` -> `user_settings`, `platform_accounts`, `goals`, etc.) and verify row counts + checksums.
6. **Cutover & Rollback**: Switch `DATABASE_URL` + `DB_DIALECT=postgres` on Server A/B; rollback by reverting env vars to SQLite snapshot if needed.
- **Estimated Downtime**: **< 5 minutes** (maintenance window during export/import).
