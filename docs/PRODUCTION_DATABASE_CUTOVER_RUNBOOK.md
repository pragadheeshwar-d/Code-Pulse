# CodePulse — Production Database Cutover Runbook (Security-Reviewed)

**Status:** Security-reviewed. **Do not execute until explicitly authorized.**

## 1. SSH Tunnel Security (`codepulse` & `codepulse1`)
1. **Verify SSH Host Fingerprint Independently (never trust unverified `ssh-keyscan`):**
   ```bash
   ssh-keyscan -p 2222 ssh.instabox.sh > /tmp/instabox_hostkey.pub
   ssh-keygen -lf /tmp/instabox_hostkey.pub
   # Operator MUST verify the printed SHA256 fingerprint against InstaBox's published host key before:
   install -d -m 700 ~/.ssh
   cat /tmp/instabox_hostkey.pub >> ~/.ssh/known_hosts
   chmod 600 ~/.ssh/known_hosts
   rm -f /tmp/instabox_hostkey.pub
   ```
2. **Supervised Tunnel Unit (`/etc/systemd/system/codepulse-pg-tunnel.service`):**
   ```ini
   [Unit]
   Description=CodePulse Encrypted SSH Tunnel to PostgreSQL (codepulse2)
   After=network-online.target
   Wants=network-online.target

   [Service]
   Type=simple
   User=user
   Group=user
   ExecStart=/usr/bin/ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=yes -L 127.0.0.1:5432:127.0.0.1:5432 -p 2222 ibssh_y4i623vidoxhlmyvpcx7tlkxem@ssh.instabox.sh
   Restart=always
   RestartSec=5

   [Install]
   WantedBy=multi-user.target
   ```

## 2. Credential Management (No Passwords in CLI Arguments)
Store `DATABASE_URL` in `/data/codepulse/.pg_env` (`chmod 600`, owned by `user:user`) and reference it via `EnvironmentFile=/data/codepulse/.pg_env` in `codepulse-backend.service`. Never pass `DATABASE_URL` or passwords as command-line arguments.

## 3. Controlled Production Migration Sequence
1. **Maintenance Window:** Stop `codepulse-backend.service` on `codepulse` and `codepulse1` (freezes writes and background cron jobs).
2. **Consistent SQLite Backup & Integrity Check:**
   ```bash
   node --input-type=module -e "import { DatabaseSync } from 'node:sqlite'; const db = new DatabaseSync('/data/codepulse/codetrack.sqlite', { readOnly: true }); db.exec(\"VACUUM INTO '/data/codepulse/backups/codetrack_pre_pg_cutover.sqlite'\"); db.close();"
   node --input-type=module -e "import { DatabaseSync } from 'node:sqlite'; const b = new DatabaseSync('/data/codepulse/backups/codetrack_pre_pg_cutover.sqlite', { readOnly: true }); console.log(b.prepare('PRAGMA integrity_check').get()); b.close();"
   ```
3. **Run PostgreSQL Schema Migrations (using `.pg_env`):**
   ```bash
   (set -a; . /data/codepulse/.pg_env; set +a; node --input-type=module -e "import { postgresAdapter } from '/data/workspace/codepulse/backend/dist/db/adapter/postgres.adapter.js'; postgresAdapter.connect(process.env.DATABASE_URL); console.log(await postgresAdapter.runMigrations()); await postgresAdapter.disconnect();")
   ```
4. **Migrate All 13 Tables & Verify Checksums:**
   ```bash
   (set -a; . /data/codepulse/.pg_env; set +a; SQLITE_SOURCE_PATH=/data/codepulse/backups/codetrack_pre_pg_cutover.sqlite node scripts/migrate-sqlite-to-postgres.mjs)
   ```
   Confirm all 13 tables report `"status": "verified"`.
5. **Acquire Initial Ownership Epoch (Renewable Lease, Token Saved to `.pg_env`):**
   Acquire a short-lived renewable lease (e.g., `60000` ms) and write `REPLICATION_LEADERSHIP_EPOCH` + `REPLICATION_FENCING_TOKEN` directly into `/data/codepulse/.pg_env` without printing the token to stdout.
6. **Start Services:** Start `codepulse-backend.service` on `codepulse` (`NODE_ROLE=primary`) and `codepulse1` (`NODE_ROLE=standby`, `ALLOW_AUTOMATIC_FAILOVER=false`).

## 4. Cutover Validation Smoke Tests
- `GET /health/database` (`ok: true`, `mode: "postgres"`)
- `GET /health/ownership` (`holderNodeId: "codepulse"`, `leadershipEpoch: 1`)
- `GET /health/replication`, `GET /health/recovery`, `GET /health/standby`
- Standby write rejection: `POST /api/goals` on `codepulse1` returns `503 STANDBY_READ_ONLY`
- Primary login, profile/settings read+write, platform sync, leaderboard, and background job execution.

## 5. Rollback Decision Tree
- **Branch A — Before PostgreSQL Accepts Any Production Writes:**
  1. Stop `codepulse-backend.service` on `codepulse` and `codepulse1`.
  2. Remove `DATABASE_URL` from `.env` / `.pg_env`.
  3. Restart `codepulse-backend.service` on preserved `/data/codepulse/codetrack.sqlite`.
- **Branch B — After PostgreSQL Has Accepted Production Writes:**
  - **NEVER** revert to stale SQLite data.
  - Keep PostgreSQL authoritative; restore from `pg_dump` / WAL backup on `codepulse2` or fix forward.
