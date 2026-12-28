# 02 — Identity Consistency (`F-005`)

- **Canonical Identity Contract**: Better Auth `"user"` is the canonical authentication identity; `users` is the linked domain profile (`users.id = "user".id`, `users.auth_user_id` unique index).
- **Implemented Files**:
  - `backend/src/services/identity.service.ts`: `ensureDomainUserProfile()`, `syncDomainUserUpdate()`, `auditIdentityConsistency()`. Uses `pg_advisory_xact_lock` + `ON CONFLICT (id) DO NOTHING`; throws `AMBIGUOUS_IDENTITY_CONFLICT` if a distinct `userId` collides on email (never silently merges).
  - `backend/src/auth/auth.ts`: Wired Better Auth `databaseHooks.user.create.after` and `databaseHooks.user.update.after` so email/password and Google OAuth sign-ups automatically provision `users` + `user_settings`.
  - `backend/src/db/postgres-schema.ts`: Added Migration `014_identity_and_integrity_constraints` with `auth_user_id` unique index and safe non-destructive backfill.
