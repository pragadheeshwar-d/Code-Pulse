# 04 — Dashboard and Query Optimization

- **Consolidated Student Dashboard**: Added `GET /api/dashboard/summary` in `backend/src/routes/api.routes.ts` replacing the 10-request frontend waterfall with 1 consolidated, L2-cached call.
- **Professor Dashboard Optimization (`backend/src/routes/portal.routes.ts`)**:
  - `/api/professor/overview`: Replaced 5 separate queries (including global `user_problems` full-table scan) with 1 institution-scoped SQL summary query using `leaderboard_scores`, wrapped in `layeredCache`.
  - `/api/professor/students`: Replaced separate `COUNT(*)` + correlated `user_problems` subquery per row with `COUNT(*) OVER()` + `leaderboard_scores.verified_problems_count`.
