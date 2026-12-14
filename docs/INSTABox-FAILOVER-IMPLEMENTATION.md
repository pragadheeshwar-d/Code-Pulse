# InstaBox Failover Implementation Status

## Scope

The local safety core is implemented in `services/failover-controller/`. It is platform-neutral and does not call InstaBox APIs.

## Safety model

- One active writer is represented by an expiring ownership lease.
- Each promotion creates a new epoch and fencing token.
- Expired, stale, or mismatched tokens reject writes.
- Replication records are checksum verified, ordered, and idempotent.
- Promotion is refused when the target sequence is behind the primary.
- The source lease is explicitly fenced before a new lease is acquired.

## Database decision

Live SQLite file copying is not used. The production adapter must replicate committed application transactions through an ordered journal or transactional outbox. A standby must not be promoted until its applied sequence equals the primary's committed sequence and integrity checks pass.

## InstaBox integration status

Not implemented or executed yet. Account-specific lifecycle clients still need to be added around the official InstaBox API, with separate credentials for each account. No lifecycle commands, port changes, or production database operations are authorized by this implementation.

## Known blockers

- Cross-account controller placement is not selected.
- A stable public traffic router that remains available while either application machine is suspended is not verified.
- The existing Cloudflare failover proxy cannot be used for an InstaBox-only deployment without migration.
- The Express application database does not yet expose a complete transactional replication outbox for every persistent CodePulse table.
- Local service dependencies for the new package are not installed, so its automated test command remains to be run after dependency installation.
