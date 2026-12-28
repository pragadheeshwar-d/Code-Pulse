# 24 — Risk and Decision Register

## 1. Pending User Decisions (Blocking Phase 8 / Policy Details)

| ID | Decision Area | Proposed Default / Options | Impact |
|---|---|---|---|
| **D-01** | **Final API Routing Provider** | Option A: Reuse & harden `gateway-worker/` (Cloudflare Worker + DO) [Recommended]; Option B: Vercel Functions; Option C: External proxy | Determines Phase 8 & `deploy.yml` |
| **D-02** | **InstaBox Runtime & Rotation Policy** | Verify actual InstaBox daily/session quotas & wake-up APIs before locking 7h (`25200s`) rotation | Prevents unexpected mid-day outages |
| **D-03** | **Sync Cooldown & Daily Limits** | `SYNC_COOLDOWN_HOURS=6`, `MAX_USER_SYNCS_PER_DAY=4` | Balances freshness vs. Neon/API limits |
| **D-04** | **Institution Enrollment Policy** | Default `approval_required`, configurable per institution (`direct`, `approval`, `invite`) | Controls student onboarding friction |
| **D-05** | **Professor Permission Boundaries** | Institution Admin tier inside Portal 2 vs. Professor read/course/assignment permissions | Controls campus governance |
| **D-06** | **Cache & Snapshot Retention** | L2 TTL 60s–300s; `stat_snapshots` retention (e.g., 365 days) & `sync_logs` pruning (30–90 days) | Controls Neon storage growth |
| **D-07** | **Course & Assignment Evaluation** | Auto-eval for Codeforces/AtCoder/recent LeetCode; manual/unverified fallback for GFG/CodeChef | Prevents false-positive completions |

## 2. Key Technical Risks
- **R-01**: InstaBox free/current plan may not support automated wake-up or 24/7 continuous alternation if daily runtime quotas are exhausted.
- **R-02**: CodeChef and GeeksforGeeks HTML scraping (`F-019`) can break without notice if upstream markup changes.
- **R-03**: Cross-server L2 cache staleness on role/membership revocation if `authz_version` invalidation is not enforced.
