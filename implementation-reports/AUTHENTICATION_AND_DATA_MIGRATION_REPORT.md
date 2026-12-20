# Authentication & Data Migration Report — CodePulse

- **Better Auth (`backend/src/auth/auth.ts`)**: Uses `postgresAdapter.getPool()` when `DATABASE_URL` is set (`"user"`, `"session"`, `"account"`, `"verification"`).
- **Custom Auth Routes (`backend/src/routes/auth.routes.ts`)**: Uses `withAuthoritativeTransaction` + `postgresAdapter.query`.
- **Limitation / Blocker Documented**: Better Auth's internal `pg.Pool` adapter executes its own SQL queries without `SELECT ... FROM ownership_state WHERE id = 1 FOR UPDATE`. Better Auth mutations are protected at the HTTP layer by `writeAdmissionMiddleware`, not inside Better Auth's internal SQL transaction.
- **Data Preservation**: Existing users, password hashes, platform accounts, goals, and settings can be preserved via `codetrack.sqlite` -> Neon import with boolean/timestamp normalization. Production reconciliation has not yet been executed (awaiting approval).
