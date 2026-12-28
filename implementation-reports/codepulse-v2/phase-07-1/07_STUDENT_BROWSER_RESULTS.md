# Phase 7.1 — Student Portal Browser Results

Executed in Chromium against isolated PostgreSQL + backend + Vite (`frontend/e2e/codepulse-v2.spec.ts`):

- **Registration & Email Verification**: Verified `/register` UI sign-up -> Better Auth user creation -> email verification -> `/login` sign-in.
- **Activity Heatmap & Insights**: Verified `/student/activity` renders active green cells (`> 4` including 4 legend swatches), `Active Days: 22`, `Current Streak: 2 days`, and `Active Days This Month: 2` (`evidence/screenshots/student-activity-heatmap.png`).
- **Attended Contests & Rating Performance**: Verified `/student/contests` renders `Contests Participated: 2`, `Best Rank: #512`, `Highest Rating: 1842`, `Average Delta: +46`, and Rating Performance chart (`evidence/screenshots/student-contests-rating.png`).
- **Public Profile Privacy**: Fixed `GET /api/public/profile/:handle` PostgreSQL queries (`api.routes.ts`) and verified anonymous access to `/u/:handle` shows profile when `is_public = 1` and hides it after `PATCH /api/settings/visibility` (`is_public: false`).
- **Browser Cache Isolation**: Verified Student A -> logout -> Student B shows zero Student A contests and `4` (legend-only) heatmap swatches.
- **Enrollment & Revocation**: Covered by `phase5_student_portal.test.ts` + E2E suspension/revocation checks.
