# 05 — Data Integrity and Transactions

- **Database-Level Constraints Added (`014_identity_and_integrity_constraints`)**:
  - `idx_users_auth_user_id_unique`: `UNIQUE` partial index on `users(auth_user_id) WHERE auth_user_id IS NOT NULL`.
  - `idx_join_requests_pending_unique`: `UNIQUE` partial index on `join_requests(institution_id, user_id) WHERE status = 'pending'` preventing duplicate pending enrollment requests.
  - `idx_users_email_lower`: Case-insensitive email lookup index `users(LOWER(email))`.
- **Verified**: `platform_accounts` already enforces `UNIQUE(user_id, platform)`, `institution_members` enforces `UNIQUE(institution_id, user_id)`, `sync_jobs` enforces `idx_sync_jobs_active_user`, and `request_idempotency` enforces `UNIQUE(user_id, method, path, idempotency_key)`.
