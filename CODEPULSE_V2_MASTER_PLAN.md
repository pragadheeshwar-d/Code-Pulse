# CodePulse V2 — Master Development Plan

**Status**: Phase 0 Closed — Architecture Approved (`D-01`–`D-07`), Provider Capabilities Pending Verification  
**Baseline**: `main@300dbf05495c36ef251226aafabb09ac4bf82763` + Dirty Working Tree (38 modified, 48+ untracked files preserved)  
**Audit Baseline**: Dec 26, 2026 (estimated 86% audit coverage, backend `npm test` failed with `exit 1` despite 148 passing assertions, 3 P0 / 7 P1 / 8 P2 / 4 P3 / 3 P4)

---

## 1. Target Architecture

```mermaid
flowchart TB
  Users["Users"] --> FE["Vercel Frontend (React 18 + Vite 6 + L1 IndexedDB Cache)"]
  FE -->|"HTTPS (VITE_API_BASE_URL)"| Router["Cloudflare Worker Gateway + RoutingCoordinatorDO (Approved D-01)"]
  Router -->|"Active (Conditional 7h Rotation D-02)"| A["InstaBox Server A (codepulse)\nExpress + Better Auth + L2 ReadCache"]
  Router -.->|"Standby / Draining / Cooldown"| B["InstaBox Server B (codepulse1)\nExpress + Better Auth + L2 ReadCache"]
  A -->|"pg.Pool (max=5, TLS)"| DB["Neon PostgreSQL (Sole Authoritative DB)"]
  B -->|"pg.Pool (max=5, TLS)"| DB
```

- **Three Primary Portals**: (1) Student / Public Portal, (2) Professor Portal (with Institution Admin permission tier), (3) Super Admin Portal.
- **Snapshot-First, Cache-First**: L1 Browser (IndexedDB/SWR, cleared on logout) -> L2 Bounded Backend `ReadCacheManager` (`authz_version`-aware) -> L3 Neon PostgreSQL. Zero external platform fetches on page views.
- **Controlled Sync**: `ENABLE_AUTO_SYNC=false`, `6h` cooldown, `4/day` quota, dynamic connected-platform discovery across all 6 platforms, lease-fenced `sync_jobs`, and safe shutdown drain.

---

## 2. Roadmap Summary (Phases 1–10)

1. **Phase 1 (2–3d)**: Fix `F-001` (`user_default`), `F-002` (sync shutdown drain), `F-004` (`better-auth` CVE), `F-007` (500 leaks), `F-008` (`/login` verify), `F-009` (password), `F-011`, `F-016`, `F-017`, `F-021`.
2. **Phase 2 (2–3d)**: Unify `"user"`/`users` (`F-005`), remove prod SQLite fallback (`F-006`), clean legacy `002` tables (`F-014`).
3. **Phase 3 (3–4d)**: L1/L2 caches, `authz_version` invalidation, `/api/dashboard/summary`, Neon cold-start timeout (`F-018`).
4. **Phase 4 (2–3d)**: Cooldowns, quotas, all 6 platforms in sync engine, `fetchWithRetry` (`F-013`), bounded `questionMetaCache` (`F-015`).
5. **Phase 5 (3–4d)**: Student Portal enrollment, campus dashboard, courses & assignments UI.
6. **Phase 6 (4–5d)**: Professor Portal departments, courses/modules, assignments + evidence-based auto-eval, CSV export, Inst Admin tier.
7. **Phase 7 (3–4d)**: Super Admin global dashboard, users/roles, codes, sync queues, alternation UI, audit logs.
8. **Phase 8 (3–4d)**: Approved API Router + Active–Standby alternation state machine + 2-server shared-PG tests.
9. **Phase 9 (2–3d)**: React `ErrorBoundary` (`F-010`), `ProfilePage.tsx` split & `charts-vendor` (`F-012`), a11y, responsiveness.
10. **Phase 10 (2–3d)**: Node 22 CI/CD, browser E2E, load testing, backup/restore drill, final readiness gate.

---

## 3. Detailed Documentation Index

All 26 Phase 0 documents are located in [docs/codepulse-v2/](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/docs/codepulse-v2/):
- [00_PRODUCT_VISION.md](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/docs/codepulse-v2/00_PRODUCT_VISION.md) – [08_DATABASE_USAGE_OPTIMIZATION.md](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/docs/codepulse-v2/08_DATABASE_USAGE_OPTIMIZATION.md)
- [09_SYNCHRONIZATION_ARCHITECTURE.md](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/docs/codepulse-v2/09_SYNCHRONIZATION_ARCHITECTURE.md) – [17_FRONTEND_ARCHITECTURE.md](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/docs/codepulse-v2/17_FRONTEND_ARCHITECTURE.md)
- [18_AUDIT_FINDINGS_MAPPING.md](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/docs/codepulse-v2/18_AUDIT_FINDINGS_MAPPING.md) – [25_PHASE_0_FINAL_REPORT.md](file:///e:/Praga-P/New%20Files%20-%20Local%20Disk%20backup/New-backup/Progress%20Tracker/docs/codepulse-v2/25_PHASE_0_FINAL_REPORT.md)
