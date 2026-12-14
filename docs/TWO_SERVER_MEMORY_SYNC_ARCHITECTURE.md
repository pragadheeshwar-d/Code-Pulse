# CodePulse — Two-Server Memory Synchronization Architecture

## 1. Server Topology (InstaBox Exclusive)
- **Server A (Primary):** `codepulse` (`m_agre7msxrcxknqzzduw3xatolm`) — Initial role: `primary`
- **Server B (Standby):** `codepulse1` (`m_agrggxims3std4aztn4zclmmly`) — Initial role: `standby`
- **Hosting:** InstaBox Firecracker Debian Linux micro-VMs exclusively. No external cloud providers.

## 2. Persistent State Scope
### Synchronized Durable State
- User accounts (`users`, scoped `user` metadata)
- User profiles, preferences, settings, education, social links, notification preferences (`user_settings`, `user_education`, `user_social_links`, `user_notification_preferences`)
- Platform accounts and verification challenges/audit (`platform_accounts`, `verification_challenges`)
- Coding progress, solved problems, platform statistics, activity records (`user_problems`, `stat_snapshots`, `activity_records`, `sync_logs`)
- Goals and leaderboards (`goals`, `leaderboard_scores`, `leaderboard_follows`, `leaderboard_preferences`)
- Replication metadata and checkpoints (`replication_state`, `replication_outbox`, `replication_applied`, `ownership_state`)

### Excluded Transient / Sensitive State
- Process RAM caches, session-local variables, temporary files, machine-specific environment variables
- Raw passwords, OAuth client secrets, and private tokens (never replicated as ordinary application events)

## 3. Replication Pipeline
1. **Transactional Outbox (`backend/src/db/replication.ts`)**: Every persistent mutation runs inside `withReplicatedTransaction` (`BEGIN IMMEDIATE`), atomically committing the domain change, inserting into `replication_outbox` with a SHA-256 `payload_checksum`, and incrementing `replication_state.next_sequence`.
2. **Authenticated Transport (`backend/src/replication/transport.ts`)**: Peer-to-peer HTTP/TLS endpoints under `/internal/replication/*` protected by HMAC-SHA256 (`X-CodePulse-Replication-Auth`), replay-window timestamps (`X-CodePulse-Replication-Timestamp`), peer identity verification (`X-CodePulse-Node-Id`), rate limiting, and 1 MiB payload limits.
3. **Deterministic Replay (`backend/src/replication/handlers.ts`, `backend/src/db/replication-receiver.ts`)**: Validates signature, checksum, ownership epoch, and strict sequence ordering (`sequenceNumber === applied_sequence + 1`), applies idempotently, and updates `replication_applied` + `replication_state.applied_sequence` atomically.
4. **Automatic Catch-Up & Snapshot Fallback (`backend/src/replication/sync-manager.ts`)**: Reconciles checkpoints on startup/reconnection, replays missing events incrementally, or falls back to verified resumable SQLite snapshots when outbox history is unavailable.

## 4. Ownership & Split-Brain Protection
- Single authorized writer enforced by `writeAdmissionMiddleware` (`backend/src/middleware/write-admission.middleware.ts`) and `assertWriteAuthority` inside `BEGIN IMMEDIATE` (`backend/src/db/ownership.ts`).
- Standby nodes reject all mutating `/api/*` requests with `503 STANDBY_READ_ONLY`.
- Stale primaries with mismatched `leadershipEpoch` or `fencingToken` are rejected with `503 FENCED_WRITE_REJECTED`.
- Automatic failover is disabled (`ALLOW_AUTOMATIC_FAILOVER !== 'true'`) unless an external durable ownership authority is configured and recovery is verified complete.
- Two independent SQLite databases cannot share an atomic transaction across hosts; therefore, strict single-writer fencing + epoch-ordered replication is mandatory. For multi-writer or automatic quorum failover without manual promotion, an independent durable ownership authority (or shared PostgreSQL cluster) on InstaBox is required.

## 5. Health & Monitoring Endpoints
- `GET /health/memory`
- `GET /health/replication`
- `GET /health/ownership`
- `GET /health/recovery`
