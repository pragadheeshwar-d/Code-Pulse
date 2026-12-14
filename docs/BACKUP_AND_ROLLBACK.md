# CodePulse — Backup and Rollback Strategy

## Backups
- **PostgreSQL:** `pg_dump --format=custom --file=codepulse_$(date +%F).dump "$DATABASE_URL"` stored on persistent `/data/codepulse/backups`.
- **SQLite (Pre-Migration):** Original `/data/codepulse/codetrack.sqlite` is preserved untouched during migration.

## Rollback
1. Stop `codepulse-backend.service` on `codepulse` and `codepulse1`.
2. Restore PostgreSQL dump (`pg_restore`) or revert `DATABASE_URL` / `codetrack.sqlite` if rolling back pre-cutover.
3. Keep `ALLOW_AUTOMATIC_FAILOVER` disabled until `/health/database`, `/health/ownership`, and `/health/replication` report healthy.
