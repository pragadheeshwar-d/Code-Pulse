# 17 — Frontend Architecture

## 1. Preserving Working UI & Fixing Critical Gaps
- **Routing**: Retain existing custom history router in `frontend/src/App.tsx` (avoids unnecessary rewrite), refactoring portal sub-routes into clean modular route tables.
- **Three-Portal Navigation**: Role-aware sidebar/nav switching cleanly between Portal 1 (Student), Portal 2 (Professor / Institution Admin), and Portal 3 (Super Admin).
- **Error Boundaries (`F-010`)**: Add root `AppErrorBoundary` and per-portal `PortalErrorBoundary` with retry/reset controls.
- **Bundle & Code-Splitting (`F-012`)**:
  - Move `deriveUsernameHandle` out of `ProfilePage.tsx` into `frontend/src/utils/profile.ts` so `ProfilePage` lazy-loads cleanly.
  - Split `charts-vendor` (`569.04 kB`) via manual Vite chunks or lazy chart wrappers.
- **UX States**: Add explicit `last_synced_at`, `next_eligible_sync_at`, stale-data badge, offline/503 banner, and L1 IndexedDB cache-clear on logout.
