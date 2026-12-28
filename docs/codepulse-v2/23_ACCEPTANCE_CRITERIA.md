# 23 — Acceptance Criteria

CodePulse V2 production release requires **100%** of the following gates:
1. **Portals & Features**: Exactly 3 primary portals (Student/Public, Professor + Inst Admin, Super Admin); all required workflows verified; secure institution enrollment & strict cross-institution isolation.
2. **Courses & Assignments**: Evidence-based auto-evaluation using persisted `user_problems` & `platform_accounts` (no page-load syncs); explicit unverified/manual fallback for GFG/CodeChef/older LeetCode.
3. **Database & Caching**: Neon PostgreSQL authoritative; zero production SQLite fallback; L1/L2 bounded & permission-aware caches; measured reduction in DB queries per view; `ENABLE_AUTO_SYNC=false`, cooldowns & daily quotas enforced.
4. **Two-Server Alternation**: Approved router directs traffic to active/ready InstaBox server; planned alternation & unexpected failover verified with 0 data loss, 0 duplicate mutations, 0 duplicate active sync jobs, and 0 stale worker writes.
5. **Security & Testing**: Zero P0/P1 blockers; `npm test` (unit, PG integration, 2-server, E2E) exits `0` with 0 unhandled rejections; `npm audit --omit=dev --audit-level=high` exits `0`; verified backup & restore; explicit release authorization.
6. **Target Quality Score**: >= 95/100 using the transparent 100-point audit rubric.
