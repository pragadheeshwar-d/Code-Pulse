# 09 — Remaining Findings (Deferred to Phases 3–10)

| Finding / Scope | Summary | Assigned Phase |
|---|---|---|
| L1/L2 Caching & Retention (`D-06`) | Browser IndexedDB SWR, bounded `ReadCacheManager` LRU + cross-server invalidation, snapshot retention | Phase 3 |
| Controlled Sync (`D-03`) | 6h cooldown, 4/day quota, dynamic 6-platform sync list, `fetchWithRetry` (`F-013`), bounded `questionMetaCache` (`F-015`) | Phase 4 |
| Portal Expansions (`D-04`, `D-05`, `D-07`) | Courses/modules, evidence-based assignment auto-eval, Super Admin UIs | Phase 5–7 |
| Two-Server Alternation (`D-01`, `D-02`) | Cloudflare Worker routing, 7h alternation state machine, provider capability verification | Phase 8 |
| Frontend Quality (`F-010`, `F-012`) | React `ErrorBoundary`, `ProfilePage.tsx` split & `charts-vendor` chunking | Phase 9 |
| Legacy Directories | `backend/src/replication/*`, `ownership*.ts`, `turso.ts`, `services/memory-node/`, `services/failover-*` remain isolated until Phase 8/10 cleanup | Phase 8 / 10 |
