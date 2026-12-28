# 10 — Coding Platform Integration Audit

## 1. Platform Collector & Verifier Overview

All platform collectors extend `BaseCollector` (`backend/src/collectors/base.collector.ts`), which enforces `ALLOWED_COLLECTOR_HOSTS`, HTTPS-only, port 443-only, no embedded credentials, and manual redirect validation up to 4 hops.

| Platform | Data Source | Retry Policy | Timeout | Fragility / Risks |
|---|---|---|---|---|
| **LeetCode** | `https://leetcode.com/graphql` | `fetchWithTimeout` (no retry!) | 12000ms (5000ms meta) | Unbounded `questionMetaCache` Map in memory; no retry on 429/5xx |
| **CodeChef** | `https://www.codechef.com/users/:username` (HTML scrape) | `fetchWithTimeout` (no retry!) | 12000ms | Brittle HTML regex (`rating-number`, `var all_rating = [...]`); breaks on Cloudflare/UI changes |
| **Codeforces** | `https://codeforces.com/api/user.info`, `user.status`, `user.rating` | `fetchWithRetry` (max 2 retries, exponential backoff + jitter) | 8000–12000ms | Official JSON API; paginated up to 10 pages (10,000 submissions) with `syncCursor` |
| **GeeksforGeeks** | `https://www.geeksforgeeks.org/profile/:username` (Next.js HTML scrape) | `fetchWithTimeout` (no retry!) | 12000ms | Brittle regex on Next.js streaming payload (`total_problems_solved`); breaks if payload format shifts |
| **AtCoder** | `kenkoooo.com` (submissions/AC stats) + `atcoder.jp` (rating history) | `fetchWithRetry` | 12000ms | 6h in-memory `cachedProblemModels`; optional external `services/atcoder-verifier` (16/16 tests passed) |
| **GitHub** | `https://api.github.com/users/:username` (`backend/src/utils/github.ts`) | Single `fetch` (no retry) | 8000ms | Distinguishes 404, 429/403 rate-limit (`Retry-After`, `x-ratelimit-reset`), 504 timeout; unauthenticated 60 req/hr limit if `GITHUB_TOKEN` not used |

## 2. Verification & Findings

- **Fixture vs. Live Verification**:
  - `tests/gfg.verification.test.ts` (6 tests, including live negative username checks against `geeksforgeeks.org` taking ~1.45s each) passed.
  - `tests/atcoder.codeforces.test.ts`, `tests/github.multiuser.test.ts`, `tests/verification.ownership.test.ts`, `tests/phase6_ssrf_and_cache.test.ts` passed in backend Vitest run.
- **P2 — No `fetchWithRetry` in LeetCode, CodeChef, and GeeksforGeeks Collectors**: Transient `429` or `502/503` responses fail immediately without backoff.
- **P2 — Unbounded `LeetCodeCollector.questionMetaCache` Map**: Static in-memory `Map` grows without eviction across long-lived InstaBox process lifetimes.
- **P3 — Fragile HTML Scraping for CodeChef and GeeksforGeeks**: Dependent on third-party HTML/Next.js streaming structure.
