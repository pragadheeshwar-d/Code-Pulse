# 16 — Full Regression & Security Results

## 1. Backend Full Test Suite (2 Consecutive Runs)

- **Command**: `npm test` (`vitest run --fileParallelism=false`) in `backend/`
- **Environment**: Isolated `embedded-postgres` v19.0, Windows 11 x64, Node.js `v26.15.1`

| Run | Test Files | Tests | Exit Code | Duration | Unhandled Errors | Evidence Log |
|---|---:|---:|---:|---:|---:|---|
| **Run 1** | 35 passed (35) | 170 passed (170) | `0` | 770.60s | 0 | `evidence/backend-test-run1.log` |
| **Run 2** | 35 passed (35) | 170 passed (170) | `0` | 744.27s | 0 | `evidence/backend-test-run2.log` |

## 2. Companion Packages, Builds & Dependency Audits

| Package | Command | Result | Exit Code |
|---|---|---|---|
| **Backend Build** | `npm run build` (`tsc`) | Clean compilation | `0` |
| **Frontend Build** | `npx tsc --noEmit && npm run build` | 2,328 modules built in 6.35s | `0` |
| **Gateway Worker** | `npm run typecheck && npm test` | 7/7 files, 13/13 tests passed | `0` |
| **AtCoder Verifier** | `npm run build && npm test` | 4/4 files, 16/16 tests passed | `0` |
| **Dependency Audits (All 4 Packages)** | `npm audit --audit-level=high` | 0 vulnerabilities across `backend`, `frontend`, `gateway-worker`, `services/atcoder-verifier` | `0` |
