# 02 — Authentication Exposure Fix (`F-001`)

- **Root Cause**: `resolveAuth` in `backend/src/middleware/auth.middleware.ts` assigned `req.userId = DEFAULT_USER_ID` (`'user_default'`) to unauthenticated requests, and 21+ private `GET` endpoints in `api.routes.ts` and `domain.routes.ts` lacked `requireAuth`.
- **Implemented Remediation**:
  - Updated `resolveAuth` in `backend/src/middleware/auth.middleware.ts` to set `req.userId = undefined` when unauthenticated.
  - Removed `DEFAULT_USER_ID` fallback from `getUserId` in `backend/src/routes/api.routes.ts` and `backend/src/routes/domain.routes.ts`.
  - Added `requireAuth` to `/profile`, `/platforms`, `/stats`, `/stats/history`, `/problems`, `/problems/atcoder-categories`, `/activity`, `/goals`, `/contests`, `/analytics`, `/sync-logs`, `/users`, `/users/profile`, `/streaks`, `/progress`, `/leetcode`, `/codechef`, `/gfg`, `/codeforces`, `/atcoder`, `/github`.
  - Preserved public endpoints: `/health*`, `/api/public/profile/:handle`, privacy-filtered `/api/leaderboard/*`, and `/api/auth/*`.
- **Verification**: Covered by `backend/tests/phase1_security_reliability.test.ts` (asserting `401` across all 21 private endpoints + invalid Bearer tokens).
