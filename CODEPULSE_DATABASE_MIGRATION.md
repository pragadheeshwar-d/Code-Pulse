# CodePulse — Cloudflare D1 to SQLite Migration Plan

**Source Database:** Cloudflare D1 (`codepulse-db`, SQLite-based)  
**Target Database:** Local / Instabox.sh SQLite (`node:sqlite` `DatabaseSync` in WAL mode)  
**Safety Rule:** No production D1 writes, migrations, or destructive queries are executed during local preparation.

---

## 1. Existing Schema Inventory (31 Tables)

Both `worker/db/schema.ts` and `backend/src/db/schema.ts` define the exact same **31 tables** across 5 functional domains:

1. **Core User & Settings:** `users`, `user_settings`
2. **Better Auth:** `"user"`, `"session"`, `"account"`, `"verification"`
3. **Platform Connections & Verification:** `platform_accounts`, `verification_challenges`, `verification_audit_events`
4. **Solved Problems, Contests & Analytics:** `problems`, `user_problems`, `stat_snapshots`, `activity_records`, `goals`, `contests`, `contest_results`, `sync_logs`, `platform_topics`
5. **Smart Practice Hub & Catalog:** `practice_platforms`, `practice_topics`, `practice_patterns`, `practice_problems`, `practice_collections`, `practice_collection_problems`, `user_practice_progress`, `user_recommendation_history`, `user_learning_preferences`, `catalog_sync_state`, `catalog_sync_logs`, `problem_patterns`, `problem_companies`

### Index Reconciliation Required
`worker/db/schema.ts` defines **37 indexes**, whereas `backend/src/db/schema.ts` defines **30 indexes**. Before migrating data, `backend/src/db/schema.ts` will be updated to include the 9 missing performance/lookup indexes:
- `idx_activity_records_user_platform_date` on `activity_records(user_id, platform, activity_date DESC)`
- `idx_platform_accounts_user_status` on `platform_accounts(user_id, connection_status)`
- `idx_practice_problems_ext_id` on `practice_problems(platform, external_id)`
- `idx_practice_problems_lower_slug` on `practice_problems(LOWER(slug))`
- `idx_problems_platform_external` on `problems(platform, external_problem_id)`
- `idx_stat_snapshots_account_rec` on `stat_snapshots(platform_account_id, recorded_at DESC)`
- `idx_stat_snapshots_user_platform_rec` on `stat_snapshots(user_id, platform, recorded_at DESC)`
- `idx_user_email` on `"user"("email")`
- `idx_user_problems_user_problem` on `user_problems(user_id, problem_id)`

And preserve `backend/src/db/schema.ts`'s unique partial index:
- `idx_verified_platform_account` on `platform_accounts(platform, LOWER(username)) WHERE is_verified = 1` (prevents multi-tenant account spoofing).

---

## 2. D1 vs. Node.js SQLite Operational Differences

| Aspect | Cloudflare D1 | Node.js `node:sqlite` (`DatabaseSync`) | Handling |
|---|---|---|---|
| **API** | Async (`await db.prepare().bind().all()`) | Synchronous (`db.prepare().all()`) | `backend/` already uses sync `DatabaseSync` across all services. |
| **Concurrency** | Cloudflare-managed D1 proxy | Local file with `PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 10000;` | Keep WAL mode + `busy_timeout = 10000` + `BEGIN IMMEDIATE` for multi-statement writes. |
| **Foreign Keys** | Enforced per D1 query | Must be enabled per connection (`PRAGMA foreign_keys = ON;`) | Already enabled in `backend/src/db/database.ts`. |
| **Export Format** | `wrangler d1 export codepulse-db --remote --output=d1_export.sql` | SQLite SQL dump | Export contains `PRAGMA defer_foreign_keys=TRUE` or table `INSERT`s; import into a fresh SQLite DB with schema initialized first. |

---

## 3. Repeatable Migration & Validation Strategy

### Step 1: Schema Initialization (Local / Target)
1. Initialize a clean target SQLite database using `backend/src/db/schema.ts` (`initializeDatabase()`) and `database/migrations/migrate.js` so all 31 tables, constraints, and 39+ indexes exist.

### Step 2: Safe Read-Only Export (Only When Approved for Cutover)
```bash
# Read-only export from Cloudflare D1 (never modifies production D1)
npx wrangler d1 export codepulse-db --remote --output=d1-backup.sql --no-schema
```

### Step 3: Repeatable Import & Validation Script (To Be Built Locally)
We will create a safe, idempotent migration & validation script (`scripts/migrate-d1-to-sqlite.mjs`) that:
1. Operates inside a transaction (`BEGIN IMMEDIATE ... COMMIT`, rolling back on any error).
2. Preserves all UUID/text primary keys (`users.id`, `user.id`, `platform_accounts.id`, `goals.id`, etc.), timestamps, `is_verified` flags, `verification_challenges`, and `user_practice_progress`.
3. Disables foreign keys only during bulk load (`PRAGMA foreign_keys = OFF;`) if table insertion order varies, then re-enables and runs **`PRAGMA foreign_key_check;`** before committing.
4. Validates post-migration integrity:
   - **Row count parity** across all 31 tables.
   - **Foreign key integrity** (`PRAGMA foreign_key_check` returns 0 rows).
   - **SQLite integrity** (`PRAGMA integrity_check` returns `ok`).
   - **Unique constraint verification** (no duplicate `user.email`, `platform_accounts(user_id, platform)`, or verified `(platform, LOWER(username))`).
   - **Representative record spot-checks** (users, verified platform accounts, GitHub connections, practice progress, goals).

### Step 4: Local Verification (Before Any Production Cutover)
- Test the migration script against a **synthetic / local SQLite dataset** (and/or local `.wrangler` state) during the Local Testing phase.
- Test backup (`sqlite3 ... ".backup ..."`) and restore procedures locally.
