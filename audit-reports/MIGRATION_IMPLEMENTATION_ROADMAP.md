# Migration Implementation Roadmap — CodePulse

| Phase | Objective | Key Files | Risk |
|---|---|---|---|
| **A. Backup & Baseline** | Snapshot SQLite & Neon; verify baseline tests | `scripts/backup-sqlite.mjs` | Low |
| **B. Schema Completion** | Run `postgresAdapter.runMigrations()` (`001`–`008`) | `backend/src/db/postgres-schema.ts` | Low |
| **C. Adapter & Route Cutover** | Remove/gate remaining `getDb()` calls in routes/services | `settings.routes.ts`, `api.routes.ts`, `domain.routes.ts` | Medium |
| **D. Auth & Fencing** | Enforce `withPostgresFencedTransaction` on all mutations | `backend/src/db/postgres-fencing.ts` | High |
| **E. Background Jobs** | Ensure `sync.job.ts` uses PostgreSQL + primary-only lock | `backend/src/jobs/sync.job.ts` | Medium |
| **F. Data Migration** | Export SQLite -> transform -> import -> reconcile | `codetrack.sqlite` -> Neon | Medium |
| **G. Server A/B Failover** | Wire `AlternationController` + InstaBox lifecycle API | `backend/src/server.ts`, `alternation-controller.ts` | High |
| **H. Cutover & Monitor** | Switch `DATABASE_URL` to Neon; monitor `/health/ready` | `vercel.json`, `AdminSystemHealthPage.tsx` | Medium |
