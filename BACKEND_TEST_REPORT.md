# CodePulse — Backend Test Report

**Test Date:** 2026-12-07  
**Node.js Version:** `v26.13.1`  
**Test Runner:** `vitest run --fileParallelism=false` (`backend/`)

---

## 1. Summary of Executed Checks

| Check | Command | Result | Notes |
|---|---|---|---|
| **TypeScript Build** | `cd backend && npm.cmd run build` (`tsc`) | **PASSED (0 errors)** | Fixed 3 pre-existing TS errors in `catalogSync.service.ts` and `codeforces.adapter.ts`. |
| **Vitest Suite (Post-Edit)** | `cd backend && npm.cmd test` | **54 passed / 47 failed (101 total across 12 files)** | **7/12 files passed completely.** All 47 failures in the remaining 5 HTTP-loopback files (`verification.ownership.test.ts`, `github.multiuser.test.ts`, `security.penetration.test.ts`, `integration.test.ts`, and 1 HTTP test in `atcoder.codeforces.test.ts`) failed with `connect EACCES 127.0.0.1:<port>` / `::1:<port>` due to sandbox loopback TCP socket restrictions—not application logic errors. |
| **Production Startup Smoke Test** | `NODE_ENV=production PORT=5099 DATABASE_PATH=<scratch> node backend/dist/server.js` | **PASSED** | Verified `[DB] Database schema and tables initialized.`, `[Server] CodePulse Backend running on http://0.0.0.0:5099`, and `[AutoSync]` scheduler startup. |
| **SQLite Migrations & Validation** | `node database/migrations/migrate.js` + `node scripts/migrate-d1-to-sqlite.mjs --validate-only` | **PASSED** | All 11 SQL migrations applied; `integrity: "ok"`, `fkViolations: 0` across all 31 tables. |
| **Online Backup & Integrity Check** | `node scripts/backup-sqlite.mjs` | **PASSED** | `VACUUM INTO` snapshot created and verified with `PRAGMA integrity_check = ok`. |

---

## 2. Remaining Verification Required Outside Sandbox

Run `cd backend && npm test` on the target host (or outside the loopback-restricted sandbox) to verify the 47 HTTP-loopback tests in:
- `backend/tests/verification.ownership.test.ts`
- `backend/tests/github.multiuser.test.ts`
- `backend/tests/security.penetration.test.ts`
- `backend/tests/integration.test.ts`
- `backend/tests/atcoder.codeforces.test.ts` (the 1 HTTP route test)
