# 15 — Rollback and Compatibility

- **Additive & Backward-Compatible**: Phase 1 made zero destructive database schema changes (`POSTGRES_MIGRATIONS` untouched).
- **Compatibility Note**: Existing users with passwords shorter than 15 characters can still log in via `bcrypt.compare` / Better Auth; only **new registrations** and **password resets** enforce the 15–64 character policy.
- **Rollback**: Each Phase 1 change is isolated to backend middleware/routes/services and `better-auth@^1.7.32` lockfiles and can be reverted cleanly per file if needed.
