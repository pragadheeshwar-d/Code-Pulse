# 11 — Remaining Findings & Limitations

1. **Live External Platform Verification**:
   - All Phase 4 collector, circuit-breaker, retry, and two-process tests ran against isolated fixtures and simulated network boundaries rather than live LeetCode/CodeChef/Codeforces/GeeksforGeeks/AtCoder/GitHub accounts to respect platform rate limits and terms. Live platform HTML/GraphQL responses remain subject to upstream schema changes.
2. **Later-Phase Scope**:
   - Student/Professor/Admin portal expansions (Phases 5–7), Cloudflare Worker alternation state machine & 7-hour server rotation (Phase 8), and production deployment (Phase 10) remain intentionally out of scope for Phase 4.
