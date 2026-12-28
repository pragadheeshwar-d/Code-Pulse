# 03 — PostgreSQL-Only Production (`F-006`)

- **Implemented Remediation**:
  - `backend/src/app.ts`: `createApp()` throws `POSTGRES_REQUIRED_IN_PRODUCTION` when `NODE_ENV === 'production'` and `DATABASE_URL` is missing, and never calls `sqliteAdapter.connect()` in production.
  - `/health/ready` and `/health/database` never fall back to `sqliteAdapter` in production or when `ALLOW_DEV_SQLITE !== 'true'`, returning `503 POSTGRES_CONFIGURATION_MISSING` or `DATABASE_UNAVAILABLE` instead.
  - `backend/src/db/database.ts`: `getDb()` throws `SQLITE_DISABLED_IN_PRODUCTION` in `NODE_ENV === 'production'`.
  - `ReadCacheManager` (`backend/src/db/read-cache.ts`) remains preserved as a non-authoritative local cache.
