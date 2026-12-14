# CodePulse — Dedicated InstaBox PostgreSQL Server Plan (Server C)

**Status:** Read-only planning only. No machines created, modified, or provisioned.

## 1. Verified InstaBox Platform Capabilities (`instabox usage --json`, `instabox help`)
- **Current Account (`org_80d831e0a60d42099446bc5caab72f95`):** `tier: "free"`, `maxMachines: 1` (occupied by `codepulse`), `allowedSpecs: [{ vcpus: 4, memMiB: 8192, persistentDiskGiB: 20 }]`, `maxSnapshots: 5`, `maxStoredGiB: 200`.
- **Paid Plan Capabilities (`instabox help`):**
  - `pro` / `builder` / `team` plans support `--auto-suspend 0` (always-on), unlimited `maxRunMinutes` (no runtime cooldowns), and `resize <id> --disk <N>` for persistent `/data` volumes (e.g., 50–100 GiB).
  - `/data` persists across machine pauses, stops, and restarts (`storage.persistent: true`).
  - Published ports expose HTTP/HTTPS via managed proxy (`instabox port publish`); raw TCP port `5432` between separate orgs requires either `port-forward` / WireGuard/SSH tunnel or a published TCP/TLS endpoint (private cross-org VPC is **not** verified in `instabox help`).
- **Unverified:** Exact monthly USD pricing for `pro`/`builder`/`team` plans, per-GiB disk pricing, and egress pricing (not exposed by `instabox usage --json`).

## 2. Server C Specification & PostgreSQL Design
- **Machine:** 4 vCPU, 8 GiB RAM, 50–100 GiB persistent `/data` disk (`--auto-suspend 0`, paid plan).
- **PostgreSQL:** PostgreSQL 16+ LTS (or 17/19) with `data_directory = '/data/postgres/data'`, WAL archiving to `/data/postgres/wal_archive`.
- **Role & Auth:** Least-privilege `codepulse_app` role (`scram-sha-256`), `ssl = on`, `pg_hba.conf` requiring `hostssl`.
- **Pooling & Timeouts:** App-side `pg.Pool` (`PG_POOL_MAX=10`, `PG_STATEMENT_TIMEOUT_MS=10000`).
- **Backups & Monitoring:** Daily `pg_basebackup` / `pg_dump --format=custom` to `/data/postgres/backups` + InstaBox snapshots (`instabox snapshot save`); monitor `/data` disk usage (`instabox disk <id> --json`).

## 3. CodePulse Integration Confirmation
- Both `codepulse` (Primary) and `codepulse1` (Standby) share `DATABASE_URL` (`PG_SSL=true`).
- Every protected mutation uses `withAuthoritativeTransaction()` -> `withPostgresFencedTransaction()` (`SELECT ... FROM ownership_state WHERE id = 1 FOR UPDATE`).
- Server B (`NODE_ROLE=standby`) rejects writes (`503 STANDBY_READ_ONLY`), receives event-driven outbox batches, and `ALLOW_AUTOMATIC_FAILOVER=false` remains disabled.
- Database unavailability fails closed (`503 WRITE_AUTHORITY_UNAVAILABLE`).

## 4. Deployment & Rollback Sequence (Post-Approval)
1. Upgrade workspace to paid plan (`instabox workspace plan <ws> pro|builder|team`).
2. Create Server C (`instabox create --name codepulse-pg --vcpus 4 --mem-mib 8192 --auto-suspend 0`) and resize `/data` to 50–100 GiB.
3. Install PostgreSQL under `/data/postgres/data`, configure TLS + `codepulse_app`, and run `postgresAdapter.runMigrations()`.
4. Run `scripts/migrate-sqlite-to-postgres.mjs` from `/data/codepulse/codetrack.sqlite` (preserving original SQLite untouched).
5. Acquire Epoch 1 (`acquirePostgresOwnership`) and start `codepulse` + `codepulse1` with `DATABASE_URL`.
6. **Rollback:** Stop app services, restore `pg_dump` (or revert to `/data/codepulse/codetrack.sqlite` pre-cutover), and keep `ALLOW_AUTOMATIC_FAILOVER=false`.
