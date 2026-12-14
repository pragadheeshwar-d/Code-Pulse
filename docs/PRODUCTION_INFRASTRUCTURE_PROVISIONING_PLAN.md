# CodePulse — Production Infrastructure Provisioning Plan

**Status:** Pending explicit user approval (no production changes executed).

## 1. Existing InstaBox Machine Capabilities (Read-Only Verified)
- **Server A (`codepulse`, `m_agre7msxrcxknqzzduw3xatolm`, `org_80d831e0a60d42099446bc5caab72f95`):**
  - 4 vCPU, 8 GiB RAM, 20 GiB persistent `/data` volume, `runtime.processesPreserved: true`.
  - Free-tier limits: `autoSuspendAfterSeconds: 1800` (30m idle), `maxRunMinutes: 120` (growing to 480m), runtime cooldowns (`5–20m` default; `60–75m` / `120–135m` back-to-back).
- **Server B (`codepulse1`, `m_agrggxims3std4aztn4zclmmly`, `org_664b1aa5201c427d99b89dad20846af8`):**
  - Identical 4 vCPU / 8 GiB RAM / 20 GiB `/data` spec in a separate organization.

## 2. PostgreSQL Hosting Options
1. **Option 1 (Recommended for Zero Cooldown Risk): Dedicated Always-On PostgreSQL (e.g., Paid InstaBox VM or Managed PostgreSQL)**
   - **Why:** Free-tier InstaBox VMs auto-suspend after 30m idle and hit 120–480m max-run cooldowns. If PostgreSQL enters cooldown, **both** `codepulse` and `codepulse1` fail closed (`503 WRITE_AUTHORITY_UNAVAILABLE`).
   - **Cost:** Paid InstaBox plan (no runtime cooldowns, `--auto-suspend 0`) or managed PostgreSQL.
2. **Option 2 (Free-Tier Only — High Cooldown Risk):** Co-locate PostgreSQL on `codepulse` (`/data/postgres`) and publish/tunnel port `5432` to `codepulse1` over TLS. Not recommended for HA because if `codepulse` suspends/cools down, `codepulse1` cannot reach PostgreSQL.

## 3. Secure PostgreSQL Connectivity Plan
- Enforce TLS (`PG_SSL=true`, `PG_SSL_REJECT_UNAUTHORIZED=true`).
- Pool limits: `PG_POOL_MAX=10`, `PG_IDLE_TIMEOUT_MS=30000`, `PG_CONNECT_TIMEOUT_MS=5000`, `PG_STATEMENT_TIMEOUT_MS=10000`.
- Dedicated least-privilege `codepulse_app` role (no superuser).

## 4. Environment Variable Matrix (Names Only)
- **Both Servers:** `NODE_ENV=production`, `DATABASE_URL`, `PG_SSL=true`, `REPLICATION_PEER_SECRET`, `REPLICATION_LEADERSHIP_EPOCH`, `REPLICATION_FENCING_TOKEN`, `WRITE_AUTHORITY_REQUIRED=true`, `ALLOW_AUTOMATIC_FAILOVER=false`.
- **Server A (`codepulse`):** `NODE_ROLE=primary`, `REPLICATION_NODE_ID=codepulse`, `REPLICATION_PEER_NODE_ID=codepulse1`, `REPLICATION_PEER_URL=https://5000-agrggxims3std4aztn4zclmmly.instabox.tech`, `STANDBY_WAKE_MODE=instabox-cli`, `STANDBY_MACHINE_ID=m_agrggxims3std4aztn4zclmmly`, `INSTABOX_API_KEY` (scoped to `org_664b1aa5201c427d99b89dad20846af8`).
- **Server B (`codepulse1`):** `NODE_ROLE=standby`, `ENABLE_AUTO_SYNC=false`, `REPLICATION_NODE_ID=codepulse1`, `REPLICATION_PEER_NODE_ID=codepulse`, `REPLICATION_PEER_URL=https://5000-agre7msxrcxknqzzduw3xatolm.instabox.tech`, `STANDBY_AUTO_SUSPEND=true`, `STANDBY_IDLE_TIMEOUT_SECONDS=120`.

## 5. SQLite-to-PostgreSQL Production Migration Procedure
1. Put `codepulse` in maintenance / read-only mode (stop writes).
2. Run `postgresAdapter.runMigrations()` (`001_initial_core_schema`, `002_ownership_and_outbox`).
3. Execute `SQLITE_SOURCE_PATH=/data/codepulse/codetrack.sqlite DATABASE_URL=<pg_url> node scripts/migrate-sqlite-to-postgres.mjs`.
4. Verify all table `status === 'verified'` and SHA-256 checksums match; keep original `/data/codepulse/codetrack.sqlite` untouched.
5. Acquire Epoch 1 in PostgreSQL (`acquirePostgresOwnership`) and start `codepulse` (`primary`) + `codepulse1` (`standby`).

## 6. Backup, Restoration & Rollback
- **Backups:** Daily `pg_dump --format=custom` to `/data/codepulse/backups` + pre-cutover SQLite snapshot preserved.
- **Rollback:** Stop `codepulse-backend.service`, restore `DATABASE_URL` dump (or revert to `/data/codepulse/codetrack.sqlite` pre-cutover), and keep `ALLOW_AUTOMATIC_FAILOVER=false`.

## 7. Cross-Organization Wake Configuration
- Create an API key in `codepulse1`'s org (`org_664b1aa5201c427d99b89dad20846af8`): `instabox keys create --name codepulse-wake --org org_664b1aa5201c427d99b89dad20846af8 --scope machines:read,machines:write`.
- Set `INSTABOX_API_KEY` on `codepulse` with `STANDBY_WAKE_MODE=instabox-cli`.

## 8. Health Checks & Failover Readiness Criteria
- Monitor `/health/live`, `/health/ready`, `/health/database`, `/health/ownership`, `/health/replication`, `/health/recovery`, `/health/standby`.
- Automatic failover remains **disabled** (`ALLOW_AUTOMATIC_FAILOVER=false`) until live `FOR UPDATE` fencing and cross-org wake latency are verified in production.

## 9. Unresolved Risks
- Free-tier InstaBox runtime cooldowns (`120–480m` max run) will block writes if PostgreSQL is hosted on a free-tier VM.
- `codepulse1` cross-org wake latency has not yet been measured live.
