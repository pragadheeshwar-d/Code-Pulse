# 11 — Security Acceptance Matrix (Phase 1)

| Verification | Expected Result | Observed Result | Evidence |
|---|---|---|---|
| Anonymous private profile request (`GET /api/profile`) | 401 | **401** (PASS) | `tests/phase1_security_reliability.test.ts` |
| Anonymous private statistics request (`GET /api/stats`) | 401 | **401** (PASS) | `tests/phase1_security_reliability.test.ts` |
| Anonymous private goals request (`GET /api/goals`) | 401 | **401** (PASS) | `tests/phase1_security_reliability.test.ts` |
| All 21 private API/domain GET endpoints | 401 | **401** (PASS) | `tests/phase1_security_reliability.test.ts` |
| Invalid bearer token | 401 | **401** (PASS) | `tests/phase1_security_reliability.test.ts` |
| Expired session / forged JWT | 401 | **401** (PASS) | `tests/security.penetration.test.ts` |
| Unverified account login (`POST /api/auth/login`) | 403 Rejected | **403 `EMAIL_NOT_VERIFIED`** (PASS) | `tests/phase1_security_reliability.test.ts` |
| Short password (< 15 chars) registration | 400 Rejected | **400** (PASS) | `tests/phase1_security_reliability.test.ts` |
| Student accessing professor APIs | 403 | **403** (PASS) | `tests/portal_rbac.test.ts` |
| Student accessing super admin APIs | 403 | **403** (PASS) | `tests/portal_rbac.test.ts` |
| Professor accessing unauthorized institution | 403 Denied | **403** (PASS) | `tests/phase3_closure_suite.test.ts` |
| Public profile with public/private visibility | Allowed / Filtered | **PASS** | `tests/settings.test.ts` |
| Oversized JSON payload (> 1 MB) | 413 | **413** (PASS) | `tests/phase5_security_hardening.test.ts` |
| Collector SSRF attempt | Blocked | **PASS** | `tests/phase6_ssrf_and_cache.test.ts` |
| Production internal exception | Sanitized response | **PASS** (`sendSanitizedError`) | `backend/src/middleware/error.middleware.ts` |
| Unauthorized production origin | Rejected | **PASS** | `tests/phase3_closure_suite.test.ts` |
| Shutdown during synchronization & pool closure | Safe drain / no pool-after-end | **0 unhandled rejections** (PASS) | `tests/single_backend_architecture.test.ts`, `backend-test-run2.log` |
| Expired job recovery & stale worker update | Safe recovery / rejected | **PASS** | `tests/pg_sync_stale_and_rbac.test.ts` |
| Automated email test | No live Brevo request | **Mock mode forced** (PASS) | `tests/phase1_security_reliability.test.ts` |
| Dependency security gate (`--omit=dev --audit-level=high`) | Pass or documented blocker | **Frontend & Verifier: 0 vulns (`exit 0`)**; Backend `better-auth` CVE resolved (dev `vitest` / `node-cron` documented) | `04_DEPENDENCY_SECURITY_REMEDIATION.md` |
