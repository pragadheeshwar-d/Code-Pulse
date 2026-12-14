# Node Database Migration Audit

## Finding

The InstaBox runtime is the existing Node.js/Express backend, not the
Cloudflare Worker. It already opens SQLite through `backend/src/db/database.ts`
using `node:sqlite`, enables WAL, foreign keys, and a busy timeout, and uses the
SQLite schema/migrations under `database/` and `backend/src/db/schema.ts`.

D1-specific code is isolated under `worker/` and `wrangler*.jsonc`. It is not
required by the Express backend startup path. The Worker remains a separate
Cloudflare deployment target and is not part of the InstaBox runtime.

## Compatibility requirements

- Keep existing SQLite table names, constraints, indexes, and API contracts.
- Keep persistent database files under an InstaBox persistent mount.
- Keep all application writes behind the existing SQLite transactional-outbox
  boundary before enabling replication.
- Keep Server B read-only while it is standby.
- Do not copy a live SQLite database and WAL as replication.

## Recommendation

Use SQLite for the first InstaBox deployment because it matches the existing
backend and minimizes application migration. Use deterministic outbox replay
and supported snapshots. Re-evaluate PostgreSQL only if InstaBox can provide a
persistent PostgreSQL service and an independent fencing authority.
