# CodePulse — Database Architecture & Migration Guide

**Source:** Cloudflare D1 (`codepulse-db`, SQLite)  
**Target:** Instabox.sh Persistent SQLite (`node:sqlite` `DatabaseSync` in WAL mode)

---

## 1. Database Selection Rationale

**Selected Engine:** **SQLite (`node:sqlite` `DatabaseSync`, WAL mode)** stored on Instabox.sh persistent `/data` storage (`/data/codepulse/codetrack.sqlite`).

- **100% SQL Dialect Compatibility:** Cloudflare D1 is SQLite. All 31 tables, 11 SQL migrations in `database/migrations/`, `PRAGMA` statements, `datetime('now', ...)`, `ON CONFLICT ... DO UPDATE`, `INSERT OR IGNORE`, and `ROW_NUMBER()` queries run natively without rewriting.
- **Zero-Overhead Operations:** Built into Node.js 22+ (`node:sqlite`), requiring no separate database daemon on the 8 GiB RAM / 20 GiB disk Instabox.sh VM.
- **Concurrency & Safety:** `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 10000` allow concurrent reads alongside serialized writes.

---

## 2. Schema & Index Reconciliation

Both `worker/db/schema.ts` and `backend/src/db/schema.ts` contain **31 identical tables**. During this task, 9 missing performance/lookup indexes from `worker/db/schema.ts` were added to [`backend/src/db/schema.ts`](file:///d:/Progress%20Tracker/backend/src/db/schema.ts) (bringing total indexes to 39), and [`backend/src/db/database.ts`](file:///d:/Progress%20Tracker/backend/src/db/database.ts) was fixed to automatically create parent directories when `DATABASE_PATH` points to a new persistent path.

---

## 3. Migration, Backup & Rollback Procedures

### Migration Tooling Created
1. [`scripts/migrate-d1-to-sqlite.mjs`](file:///d:/Progress%20Tracker/scripts/migrate-d1-to-sqlite.mjs): Imports a read-only D1 SQL export (`wrangler d1 export codepulse-db --remote --no-schema --output=d1-data.sql`) inside an atomic `BEGIN IMMEDIATE ... COMMIT` transaction, then validates `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, and all 31 table row counts.
2. [`scripts/backup-sqlite.mjs`](file:///d:/Progress%20Tracker/scripts/backup-sqlite.mjs): Creates consistent online snapshots via `VACUUM INTO`, verifies `PRAGMA integrity_check`, and enforces retention pruning.

### Rollback Strategy
- Production Cloudflare D1 (`codepulse-db`) and Cloudflare Worker (`codepulse.praga.workers.dev`) remain untouched.
- If any issue occurs after cutover, revert Vercel `VITE_API_BASE_URL` or DNS without data loss.
