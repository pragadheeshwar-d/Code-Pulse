# Production Cutover Runbook — CodePulse (Neon + Server A/B)

1. **Preflight**: Verify `NODE_ENV=production`, `DATABASE_URL` (Neon pooled), `DIRECT_URL` (Neon direct for migrations), `BETTER_AUTH_SECRET` (>=32 chars), `REPLICATION_FENCING_TOKEN`.
2. **Backup**: Snapshot `codetrack.sqlite` and create a Neon branch/snapshot.
3. **Write Freeze**: Put Server A in maintenance/read-only mode.
4. **Migrations**: Run `postgresAdapter.runMigrations()` (`001`–`008`) against Neon.
5. **Data Import & Reconcile**: Import SQLite data, verify row counts and Better Auth login.
6. **Deploy Server A (`codepulse`)**: `NODE_ROLE=primary`, `NODE_ID=codepulse`, `ENABLE_AUTO_SYNC=true`.
7. **Deploy Server B (`codepulse1`)**: `NODE_ROLE=standby`, `NODE_ID=codepulse1`, `ENABLE_AUTO_SYNC=false`.
8. **Verify**: Check `/health/ready` on Server A (`200`) and Server B (`503` for writes), then test login, dashboard, and `POST /api/sync`.
