# 22 — Technical Debt Register

| ID | Item | Category | Location | Impact | Effort |
|---|---|---|---|---|---|
| TD-01 | Legacy multi-server & replication modules | Dead Code | `backend/src/replication/*`, `ownership*.ts`, `turso.ts`, `memoryClient.ts` | Confusion, maintenance burden | Medium |
| TD-02 | Retired `gateway-worker/`, `failover-*`, `memory-node/` | Dead Infra | `gateway-worker/`, `services/failover-*`, `services/memory-node/` | CI/CD drift, audit noise | Small |
| TD-03 | Dual user tables (`users` vs Better Auth `"user"`) | Data Model | `postgres-schema.ts`, `api.routes.ts`, `syncJob.service.ts` | Ad-hoc `INSERT ... ON CONFLICT` syncs | Large |
| TD-04 | SQLite vs PostgreSQL schema drift (8 vs 18 tables) | Database | `database/migrations/*.sql` vs `postgres-schema.ts` | Test/dev parity risk | Medium |
| TD-05 | Oversized route handlers (`settings.routes.ts` 1502L, `portal.routes.ts` 1354L) | Maintainability | `backend/src/routes/` | Hard to test/maintain | Large |
| TD-06 | `App.tsx` (1433L) & `ProfilePage.tsx` static+dynamic import | Frontend | `frontend/src/App.tsx` | Defeats code splitting | Small |
| TD-07 | 443 `: any` / `as any` usages | Type Safety | `backend/src` (304), `frontend/src` (139) | Reduced compile-time safety | Medium |
| TD-08 | Root clutter (`foodbridge_paragraphs_dump.txt`, `Server SSH.txt`, `scratch/`) | Hygiene | Repository root | Risk of accidental commit | Small |
