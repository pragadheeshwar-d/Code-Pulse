# 04 — Schema and Migrations

- **Migration Added**: `014_identity_and_integrity_constraints` (`backend/src/db/postgres-schema.ts`).
- **Migration Runner Hardening (`backend/src/db/adapter/postgres.adapter.ts`)**:
  - Added SHA-256 `checksum` column to `schema_migrations` (`ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum TEXT`).
  - Advisory lock `MIGRATION_LOCK_KEY = 84729103` + per-migration `BEGIN`/`COMMIT`/`ROLLBACK` ensures concurrent startups never conflict.
