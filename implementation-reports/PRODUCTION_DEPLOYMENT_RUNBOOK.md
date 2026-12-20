# Production Deployment Runbook — CodePulse

1. **Preflight**: Verify `NODE_ENV=production`, `DATABASE_URL` (Neon pooled), `DIRECT_URL` (Neon direct), `BETTER_AUTH_SECRET` (>=32 chars), `REPLICATION_FENCING_TOKEN`.
2. **Backup**: Snapshot `codetrack.sqlite` + Neon branch/snapshot.
3. **Migrations**: Run `postgresAdapter.runMigrations()` (`001`–`008`) on Neon.
4. **Data Import & Reconcile**: Import SQLite data, verify row counts & Better Auth login.
5. **Deploy Server A (`codepulse`)**: `NODE_ROLE=primary`, `NODE_ID=codepulse`, `ENABLE_AUTO_SYNC=true`.
6. **Deploy Server B (`codepulse1`)**: `NODE_ROLE=standby`, `NODE_ID=codepulse1`, `ENABLE_AUTO_SYNC=false`.
7. **Verify**: `/health` (`dbMode: "postgresql"`), `/health/ready` (`200` on A, `503` on B), login, dashboard, `POST /api/sync` (`202`).
