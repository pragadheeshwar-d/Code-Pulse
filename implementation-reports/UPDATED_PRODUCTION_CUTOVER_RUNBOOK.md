# Updated Production Cutover Runbook — CodePulse

1. **Preflight**: Confirm `NODE_ENV=production`, `DATABASE_URL` (Neon pooled), `DIRECT_URL` (Neon direct for migrations), `BETTER_AUTH_SECRET` (>=32 chars), `REPLICATION_FENCING_TOKEN`.
2. **Backup**: Snapshot `codetrack.sqlite` + create Neon branch/snapshot.
3. **Write Freeze**: Set Server A to maintenance/read-only.
4. **Schema**: Run `postgresAdapter.runMigrations()` (`001`–`008`) via direct Neon connection.
5. **Data Import & Reconcile**: Import SQLite data, verify row counts, test Better Auth login.
6. **Deploy A (`codepulse`)**: `NODE_ROLE=primary`, `NODE_ID=codepulse`, `ENABLE_AUTO_SYNC=true`.
7. **Deploy B (`codepulse1`)**: `NODE_ROLE=standby`, `NODE_ID=codepulse1`, `ENABLE_AUTO_SYNC=false`.
8. **Smoke Test**: Verify `/health` (`dbMode: "postgresql"`), `/health/ready` (`200` on A, `503` on B), login, dashboard, `POST /api/sync` (`202`).
