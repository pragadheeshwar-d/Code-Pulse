# Phase 7.2 — PostgreSQL Auth Integrity

- **Migration `020_phase7_2_super_admin_mfa`** (`backend/src/db/postgres-schema.ts`, registered in `backend/tests/postgres.integration.e2e.test.ts`):
  - `ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "twoFactorEnabled" BOOLEAN DEFAULT FALSE;`
  - `CREATE TABLE IF NOT EXISTS "twoFactor"` (`id`, `secret`, `"backupCodes"`, `"userId"`, `verified`, `"failedVerificationCount"`, `"lockedUntil"` + indexes).
  - `CREATE TABLE IF NOT EXISTS session_mfa_assurance` (`session_id` FK -> `"session"(id)` ON DELETE CASCADE, `user_id` FK -> `"user"(id)` ON DELETE CASCADE, `mfa_verified_at`, `reauthenticated_at`, `created_at`, `updated_at` + index).
- Preserves all prior migrations `001`–`019` without altering historical checksums.
