# 22 — Master Development Roadmap (Phases 0–10)

> **Execution Rule**: Do NOT start Phase 1 until Phase 0 is explicitly approved and pending decisions are resolved.

| Phase | Objective | Key Deliverables & Scope | Est. Effort | Approval Gate |
|---|---|---|---|---|
| **Phase 0** | Architecture & Planning Freeze | Complete `docs/codepulse-v2/` + `CODEPULSE_V2_MASTER_PLAN.md` | Complete | User sign-off on Phase 0 & routing/policy decisions |
| **Phase 1** | Critical Security & Reliability | Fix `F-001` (`user_default`), `F-002` (sync drain), `F-004` (`better-auth`), `F-007` (500 leaks), `F-008` (`/login`), `F-009` (password), `F-011`, `F-016`, `F-017`, `F-021` | 2–3 days | `npm test` & `npm audit` exit `0`; 401 on anon private routes |
| **Phase 2** | PostgreSQL Foundation & Integrity | Fix `F-005` (`users` vs `"user"` trigger/hook, schema drift), `F-006` (remove prod SQLite fallback), `F-014` | 2–3 days | Fresh + upgrade PG migrations pass; 0 FK errors |
| **Phase 3** | DB Optimization & Caching | L1 IndexedDB SWR + logout clear; L2 bounded `ReadCacheManager` + `authz_version`; `/api/dashboard/summary`; `F-018` | 3–4 days | Measured query reduction per page load |
| **Phase 4** | Controlled Sync Engine | Cooldowns (`6h`), daily quotas (`4/day`), all verified connected platforms, `fetchWithRetry` (`F-013`), bounded `questionMetaCache` (`F-015`) | 2–3 days | Sync cooldown, partial failure, & lease recovery tests pass |
| **Phase 5** | Student / Public Portal | Complete enrollment UI/API, campus dashboard, courses & assignments views, sync/cache indicators | 3–4 days | All Portal 1 flows verified |
| **Phase 6** | Institution & Professor Portal | Departments, courses/modules, assignments + evidence-based auto-evaluation, announcements, CSV export, Inst Admin tier | 4–5 days | Cross-institution isolation & auto-eval verified |
| **Phase 7** | Super Admin Portal | Global dashboard, user/role management, code lifecycle, sync queue/server alternation UI, audit log viewer | 3–4 days | Super Admin RBAC & audit logging verified |
| **Phase 8** | Two-Server & Alternation | Implement approved Router (Option A/B/C), `ACTIVE`/`DRAINING`/`COOLDOWN` state machine, 2-server shared-PG tests | 3–4 days | 2-server alternation & failover tests pass with 0 data loss |
| **Phase 9** | Frontend Quality & Performance | `ErrorBoundary` (`F-010`), fix `ProfilePage.tsx` split & `charts-vendor` (`F-012`), a11y, responsiveness | 2–3 days | Clean Vite chunks; ErrorBoundary & mobile verified |
| **Phase 10** | CI/CD, Staging & Prod Verification | Update `ci.yml`/`deploy.yml` (Node 22), browser E2E, load test, backup/restore drill, final readiness score | 2–3 days | Explicit production release authorization |

**Total Estimated Effort**: ~26–36 engineering days across Phases 1–10.
