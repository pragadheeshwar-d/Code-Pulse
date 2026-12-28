# Phase 7.1 — Cache Verification

- **L1 Browser Cache (`frontend/src/utils/browserCache.ts` & `App.tsx`)**:
  - Fixed warm L1 early-return in `App.tsx` so it only returns early when `Array.isArray(d.contests)` is present, preventing older cached payloads from hiding contests.
  - Verified in Playwright Journey 5: logging out Student A and logging in Student B yields zero Student A heatmap cells and zero Student A contest ratings.
- **L2 Backend Cache (`backend/src/cache/layered-cache.ts`)**:
  - `sync.service.ts` bumps `student:${userId}` and `public_profile:${userId}` when `activities` or `contests` are synced even if `stat_snapshots` `content_hash` matches.
  - `phase6.routes.ts` scopes `professor_summary` to `institution:${institutionId}` + `v6_summary:${userId}:${memberRole}` after `resolveInstScope` validates live membership and non-suspended institution status.
