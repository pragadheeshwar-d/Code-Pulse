# CodePulse — Final Distributed Write-Safety Architecture & Operational Guide

## 1. Architecture Comparison (Phase 1)

| Criterion | Option A: Shared Authoritative PostgreSQL | Option B: Independent SQLite + External Ownership Authority |
|---|---|---|
| **Atomic ownership enforcement** | **Yes** (`SELECT ... FOR UPDATE` / `WHERE leadership_epoch = $1` inside the same ACID commit) | **No** across separate host SQLite files; **Yes** only if commits execute inside the single Authority DB (`/authority/commit`) |
| **Commit-boundary fencing** | **Provable** (even under `SIGSTOP`/GC pause) | **TOCTOU window** if domain writes commit to local SQLite; **Provable** only via single-writer mode (failover disabled) or Authority-hosted commits |
| **Network partition behavior** | Partitioned node cannot reach PostgreSQL -> fails closed | Partitioned node cannot reach Authority -> fails closed (`503 WRITE_AUTHORITY_UNCERTAIN`) |
| **Process crashes & restarts** | WAL recovery in PostgreSQL | SQLite WAL + `replication_retry_state` + `authority_ownership` |
| **InstaBox compatibility** | Requires provisioning a 3rd InstaBox VM running PostgreSQL + installing `pg` + migrating SQLite SQL | Native `node:sqlite` on existing `codepulse` & `codepulse1` (`/data`) |
| **Operational cost** | 3 VMs (2 app + 1 PostgreSQL) | 2 VMs (strict single-writer) or 3 VMs (with Ownership Authority) |

### Decision
- **Recommended Long-Term Target:** **Option A (Shared Authoritative PostgreSQL)** for any deployment requiring multi-node failover or automatic primary promotion.
- **Current Viable Mode on Existing 2-VM InstaBox Infrastructure:** **Option B in Strict Single-Writer Mode** (`codepulse` Primary, `codepulse1` Standby read-only, `ALLOW_AUTOMATIC_FAILOVER` unset/disabled) + **Atomic `/authority/commit`** contract in `ownership-authority.ts` for any Authority-serialized critical state.

## 2. Operational Preparation (Phase 4)
- **InstaBox Resources:** `codepulse` (`m_agre7msxrcxknqzzduw3xatolm`), `codepulse1` (`m_agrggxims3std4aztn4zclmmly`), and (when provisioned) a 3rd InstaBox micro-VM for PostgreSQL or Ownership Authority.
- **Persistent Volumes:** `/data/codepulse/codetrack.sqlite` (Primary), `/data/codepulse/data/codetrack.sqlite` (Standby), `/data/codepulse-authority/authority.sqlite` (Authority).
- **Required Environment Variables (names only):** `DATABASE_PATH`, `NODE_ROLE`, `REPLICATION_NODE_ID`, `REPLICATION_PEER_NODE_ID`, `REPLICATION_PEER_URL`, `REPLICATION_PEER_SECRET`, `REPLICATION_LEADERSHIP_EPOCH`, `REPLICATION_FENCING_TOKEN`, `OWNERSHIP_AUTHORITY_URL`, `OWNERSHIP_AUTHORITY_SECRET`, `WRITE_AUTHORITY_REQUIRED`, `INSTABOX_API_KEY`.
- **Secure Networking:** InstaBox managed HTTPS/TLS + HMAC-SHA256 (`X-CodePulse-Replication-Auth`, `X-CodePulse-Authority-Auth`) + 5-minute timestamp replay window + rate limiting.
- **Backup & Restore:** `createSqliteSnapshot()` (`VACUUM INTO` + SHA-256 + `PRAGMA integrity_check`), `restoreSqliteSnapshot()` (`.recovery.json` marker + `SNAPSHOT_STALE_REJECTED`), and `enforceAuthorityEpochFloor()` so restores never roll epochs backward.
- **Rollback Strategy:** Keep `ALLOW_AUTOMATIC_FAILOVER` disabled; restore verified snapshot onto standby, verify `/health/memory` & `/health/recovery`, and only then transfer ownership epoch.
- **Remaining Live Tests:** Provision external Authority / PostgreSQL on InstaBox, measure live `instabox wake` / `instabox suspend` latency on `codepulse1`, and verify live partition fail-closed behavior.
