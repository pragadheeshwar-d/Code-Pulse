# 00 — Phase 4 Residual Verification & Fixes

- **Git Baseline Note**: Local drive returned `dubious ownership` without modifying user Git config; existing user modifications were preserved untouched.
- **Residual Fixes Applied**:
  1. **GitHub Metric Separation**: Added `AND platform != 'github'` in `backend/src/services/analytics.service.ts` (`getDashboardOverview` SQLite & PostgreSQL `DISTINCT ON` branches and `getProblemsSolvedHistory`) so GitHub contribution records never inflate coding solved-problem totals.
  2. **Institution Schema Alignment**: Fixed `institutions.is_active` → `institutions.enrollment_enabled` in `backend/src/routes/portal.routes.ts` (caught by `tests/phase5_student_portal.test.ts`).
  3. **Cross-Institution Leaks Closed**: Scoped `GET /api/campus/leaderboard` and `GET /api/assignments` strictly to the caller's active `institution_members` row (`403 INSTITUTION_MEMBERSHIP_REQUIRED` for unenrolled callers on leaderboard; `[]` on assignments).
  4. **Local OAuth Fix**: Enabled `storeStateStrategy: 'database'` in `backend/src/auth/auth.ts`, aligned local dev `auth-client.ts` origin to `http://localhost:5000`, and added `errorCallbackURL` in `GoogleButton.tsx`.
