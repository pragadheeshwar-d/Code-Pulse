# Phase 7.1 — Pending Feature Inventory & Fixes

| Portal / Feature | Initial Status | Action Taken | Final Status |
|---|---|---|---|
| Activity Heatmap & Insights | BROKEN (Postgres `sync.service.ts` omitted `activity_records`) | Implemented PG `activity_records` upsert + `isIncremental` correction handling + `analytics.service.ts` date normalization | IMPLEMENTED AND VERIFIED |
| Attended Contests & Rating History | BROKEN (Postgres `sync.service.ts` omitted `contests`/`contest_results` + L1 cache skipped `getContests`) | Implemented PG `contests`/`contest_results` upsert + added `contests` to `/api/dashboard/summary` & `App.tsx` | IMPLEMENTED AND VERIFIED |
| Public Profile (`/@handle`, `/u/:handle`) | BROKEN in Postgres (`api.routes.ts` queried SQLite `getDb()`) | Migrated `users`, `user_settings`, `user_education`, `user_social_links` in `/api/public/profile/:handle` to `postgresAdapter` | IMPLEMENTED AND VERIFIED |
| Professor Portal Subpages (`courses`, `evaluations`, `announcements`, `departments`) | PARTIALLY IMPLEMENTED (imported in `App.tsx`, omitted from JSX & `Sidebar.tsx`) | Wired all 4 pages into `App.tsx` JSX, `getTabFromPathname()`, and `Sidebar.tsx` | IMPLEMENTED AND VERIFIED |
| Super Admin Portal Subpages (`dashboard`, `users`, `operations`, `security`, `config`) | PARTIALLY IMPLEMENTED (imported in `App.tsx`, omitted from JSX & `Sidebar.tsx`) | Wired all 5 pages into `App.tsx` JSX, `getTabFromPathname()`, and `Sidebar.tsx` | IMPLEMENTED AND VERIFIED |
| Super Admin MFA / TOTP Enforcement | MISSING | No `twoFactor`/TOTP plugin in `backend/src/auth/auth.ts`; classified as explicit Release Security Blocker per Stage 7.1.13 | MISSING (RELEASE BLOCKER) |
| Live Google OAuth & Live 6-Platform Sync | EXTERNAL VERIFICATION REQUIRED | Mocked at controlled boundaries; live credentials unavailable locally | EXTERNAL VERIFICATION REQUIRED |
