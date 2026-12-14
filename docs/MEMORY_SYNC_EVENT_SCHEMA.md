# CodePulse — Memory Sync Event Schema

## Replication Envelope (`ReplicationEnvelope`)
Every replicated event transmitted between `codepulse` and `codepulse1` conforms to:

| Field | Type | Description |
|---|---|---|
| `transactionId` | `string` (UUID) | Unique transaction & event identifier for idempotency |
| `sourceNodeId` | `string` | Originating server ID (`codepulse` or `codepulse1`) |
| `leadershipEpoch` | `number` | Monotonically increasing fencing epoch |
| `sequenceNumber` | `number` | Strictly contiguous per-epoch sequence number |
| `operationType` | `'insert' \| 'update' \| 'delete' \| 'custom'` | Mutation kind |
| `entityType` | `string` | Registered replay handler key |
| `entityId` | `string` | Target entity primary identifier |
| `payload` | `unknown` | Deterministic non-secret mutation payload |
| `payloadChecksum` | `string` (SHA-256 hex) | Canonical hash of envelope fields + payload |
| `schemaVersion` | `number` | Event schema version (`>= 1`) |
| `committedAt` | `string` (ISO-8601) | Commit timestamp on source node |
| `signature` | `string` (HMAC-SHA256 hex) | Peer-authenticated HMAC signature |

## Supported `entityType` Replay Handlers
- **Users & Settings:** `user-registration`, `user-settings-defaults`, `user_settings`, `profile-and-settings`, `personal-settings`, `professional-settings`, `profile-photo`, `auth-user-profile`, `auth-user-photo`, `user_notification_preferences`, `user_education`, `user_social_links`, `account-and-cascade`, `auth-user-metadata`
- **Goals:** `goal`
- **Platforms & Verification:** `platform_account`, `github-platform-account`, `verified-platform-account`, `platform-account-and-data`, `verification-challenge`
- **Sync & Stats:** `sync-log`, `platform-sync-state`, `platform-sync-batch`
- **Leaderboards:** `leaderboard-score`, `leaderboard-recalculation`, `leaderboard-follow`, `leaderboard-preferences`
- **Maintenance:** `maintenance-sync-logs`, `maintenance-stat-snapshots`, `maintenance-expired-sessions`

Unknown `entityType` values are rejected with `REPLICATION_UNKNOWN_EVENT_TYPE` without advancing `applied_sequence`.
