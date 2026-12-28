# 09 — Institution Enrollment (D-04) & Security

- **Migration `017_student_portal_onboarding_notifications`** (`backend/src/db/postgres-schema.ts`):
  - Added `join_code_revoked`, `join_code_max_uses`, `join_code_used_count` on `institutions` (reusing existing `join_code_expires_at` and `enrollment_enabled`).
  - Added `user_onboarding` and `notifications` (`idx_notifications_user_unread`).
- **Direct Enrollment (`POST /api/enrollment/join`)**:
  - Brute-force rate limiting (`enrollmentCodeLimiter`: 15 req / 15m outside tests).
  - Atomic `pg_advisory_xact_lock` on both join code and `enroll:{userId}`, row-locking `FOR UPDATE` on `institutions`.
  - Validates code existence, `enrollment_enabled`, `!join_code_revoked`, expiration, and `join_code_used_count < join_code_max_uses`.
  - Forces `role = 'student'` (client-supplied role ignored).
  - Writes `audit_logs`, inserts welcome notification, and bumps `student:{userId}` + `campus:{instId}` cache versions.
- **Leave / Revocation (`POST /api/enrollment/leave`)**:
  - Updates `status = 'removed'` (preserves history instead of deleting rows), logs to `audit_logs`, bumps cache versions, and immediately revokes access to `GET /api/campus/leaderboard` (`403`) and `GET /api/assignments` (`[]`).
