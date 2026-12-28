# 14 — Remaining Findings Register (Deferred to Phases 2–10)

| Finding ID | Severity | Summary | Assigned Phase |
|---|---|---|---|
| `F-003` | P1 | Align `deploy.yml`, `ci.yml`, `.env.example`, `app.ts` with V2 Two-Server + CF Gateway | Phase 8 / 10 |
| `F-005` | P1 | `users` vs Better Auth `"user"` duality & SQLite/PG schema drift | Phase 2 |
| `F-006` | P1 | Production SQLite fallback in `app.ts` | Phase 2 |
| `F-010` | P1 | Zero React `ErrorBoundary` components | Phase 9 |
| `F-012` | P2 | `charts-vendor` 569 kB bundle & `ProfilePage.tsx` split conflict | Phase 9 |
| `F-013` | P2 | Missing `fetchWithRetry` in LeetCode, CodeChef, GFG collectors | Phase 4 |
| `F-014` | P3 | Legacy `002` replication tables in PG schema | Phase 2 |
| `F-015` | P2 | Unbounded `LeetCodeCollector.questionMetaCache` Map | Phase 4 |
| `F-018` | P2 | Tight `PG_CONNECT_TIMEOUT_MS=5000` for Neon cold start | Phase 3 |
| `F-019` | P3 | Fragile HTML regex scraping in CodeChef & GFG | Phase 4 |
| `F-020` | P3 | 443 `any` usages & 31 `console.log`s | Phase 9 |
| `F-023`–`F-025` | P3–P4 | Legacy README drift, duplicate `vercel.json`, uninstalled `gateway-worker`/`memory-node` | Phase 8 / 10 |
| Dev-only `vitest` CVE | Dev-only | `vitest@3.2.7` (`tinypool` critical, `@vitest/mocker` moderate) requires breaking upgrade to `vitest@5.x` | Phase 10 / Separate |
