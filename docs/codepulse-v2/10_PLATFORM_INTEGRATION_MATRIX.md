# 10 — Platform Integration Matrix

| Platform | Transport / Endpoint | Retry Policy (Current -> Target) | Submission Evidence | Verification Method |
|---|---|---|---|---|
| **LeetCode** | `https://leetcode.com/graphql` | `fetchWithTimeout` -> **Upgrade to `fetchWithRetry`** + bound `questionMetaCache` | `recentAcSubmissionList` (last 20) | Bio / Profile token |
| **CodeChef** | `https://www.codechef.com/users/:u` (HTML) | `fetchWithTimeout` -> **Upgrade to `fetchWithRetry`** | Aggregate + recent list (limited timestamps) | Bio / Profile token |
| **Codeforces** | `https://codeforces.com/api/*` (JSON) | `fetchWithRetry` (2 retries, jitter) | Full `user.status` paginated (`syncCursor`) | Profile / Bio token |
| **GeeksforGeeks** | `https://www.geeksforgeeks.org/profile/:u` (Next.js HTML) | `fetchWithTimeout` -> **Upgrade to `fetchWithRetry`** | Aggregate counts (no full timestamps) | Profile token |
| **AtCoder** | `kenkoooo.com` + `atcoder.jp` | `fetchWithRetry` + 6h model cache | Full `kenkoooo` AC history (`syncCursor`) | Affiliation token (`atcoder.adapter.ts` or `atcoder-verifier`) |
| **GitHub** | `https://api.github.com/users/:u` | Single `fetch` -> **Add optional `GITHUB_TOKEN` + retry** | Public repos, followers, contributions | OAuth / Profile |

All collectors inherit `BaseCollector` SSRF protection (`ALLOWED_COLLECTOR_HOSTS`, HTTPS/443, 4-hop manual redirect validation).
