# 03 — Six-Platform Integration

- **Unified Platform Registry** (`backend/src/types/index.ts`, `backend/src/collectors/index.ts`):
  - `ALL_SUPPORTED_PLATFORMS = ['leetcode', 'codechef', 'codeforces', 'geeksforgeeks', 'atcoder', 'github']`.
  - Added `GitHubCollector` (`backend/src/collectors/github.collector.ts`) using `fetchGitHubUserProfile` and `fetchGitHubContributions` while keeping `total_solved: 0` (`metricScope: 'contributions_only'`) so GitHub activity does not inflate coding problem totals.
- **Dynamic Selection** (`backend/src/services/syncJob.service.ts`, `backend/src/services/sync.service.ts`):
  - Replaced hardcoded 3-platform subset (`['leetcode', 'geeksforgeeks', 'atcoder']`) with dynamic discovery of `connection_status = 'connected' AND is_verified = 1` accounts across all 6 supported platforms.
  - Disconnected and unverified platforms are excluded.
