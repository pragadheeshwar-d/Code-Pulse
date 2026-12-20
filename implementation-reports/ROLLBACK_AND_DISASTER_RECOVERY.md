# Rollback & Disaster Recovery — CodePulse

- **Before Post-Cutover Writes**: Revert `DATABASE_URL` / `NODE_ROLE` env vars to pre-cutover state and restore SQLite snapshot.
- **After Post-Cutover Writes**: **Do NOT** revert to an old SQLite snapshot (causes data loss). Instead, restore the Neon branch/point-in-time recovery (PITR) snapshot or fix forward on Neon.
- **Neon Outage**: Application fails closed (`503` on `/health/ready` and `writeAdmissionMiddleware`); no split-brain writes can occur.
