# Phase 7 — Full Regression & Verification Results

## 1. Backend Full Regression (2 Consecutive Passes)

- **Pass 1 (`task-1396`, `backend-test-run1.log`)**:
  - `Test Files`: `37 passed (37)`
  - `Tests`: `181 passed (181)`
  - `Duration`: `1999.07s`
  - `Exit Code`: `0` (`RUN1_EXIT=0`)
- **Pass 2 (`task-1409`, `backend-test-run2.log`)**:
  - `Test Files`: `37 passed (37)`
  - `Tests`: `181 passed (181)`
  - `Duration`: `219.40s`
  - `Exit Code`: `0` (`RUN2_EXIT=0`)

## 2. Companion Packages, Builds & Dependency Audits

- **Backend Build (`npm run build` / `tsc`, `task-1319`)**: `PASS` (`exit 0`)
- **Frontend Typecheck & Production Build (`npx tsc --noEmit && npm run build`, `task-1314`)**: `PASS` (`exit 0`, `2,337` modules built in `7.69s`)
- **Gateway Worker (`task-1337`)**:
  - `npm run typecheck`: `PASS` (`exit 0`)
  - `npm test`: `7 passed (7)` files, `13 passed (13)` tests (`exit 0`)
  - `npm audit --audit-level=high`: `0` vulnerabilities (`exit 0`)
- **AtCoder Verifier (`task-1337`)**:
  - `npm run build`: `PASS` (`exit 0`)
  - `npm test`: `4 passed (4)` files, `16 passed (16)` tests (`exit 0`)
  - `npm audit --audit-level=high`: `0` vulnerabilities (`exit 0`)
- **Backend & Frontend Dependency Audits (`task-1337`)**:
  - `backend` `npm audit --audit-level=high`: `0` vulnerabilities (`exit 0`)
  - `frontend` `npm audit --audit-level=high`: `0` vulnerabilities (`exit 0`)
- **Phase 7 Targeted Suite (`backend/tests/phase7_super_admin.test.ts`, `task-1331`)**:
  - `5/5` passed (`exit 0`)
- **500-User Benchmark (`implementation-reports/codepulse-v2/phase-07/evidence/phase7-benchmark.log`)**:
  - `adminDashboardMs`: `11.69 ms`
  - `userDirectoryPage50Ms`: `12.84 ms`
