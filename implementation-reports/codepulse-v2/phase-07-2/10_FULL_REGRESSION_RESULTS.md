# Phase 7.2 — Full Regression Results (After Final Source Changes)

| Suite / Check | Result | Timing / Details |
|---|---|---|
| Backend Regression Pass 1 (`task-1886`) | `PASS` (`38/38` files, `185/185` tests, `RUN1_EXIT=0`) | `179.54s` (`tests 92%, import 8%`) |
| Backend Regression Pass 2 (`task-1890`) | `PASS` (`38/38` files, `185/185` tests, `RUN2_EXIT=0`) | `165.06s` (`tests 92%, import 8%`) |
| Playwright Browser E2E + MFA (`task-1851`) | `PASS` (`4/4` suites, `exit 0`) | `1.3m` (Chromium against isolated PG + BE + FE) |
| Frontend Typecheck & Build (`task-1857`) | `PASS` (`exit 0`, `2,427` modules in `6.11s`) | `FE_TSC=0 FE_BLD=0` |
| Backend Build (`tsc`, `task-1857`) | `PASS` (`exit 0`) | `BE_BLD=0` |
| Gateway Worker (`tsc` + `vitest` + `audit`, `task-1857`) | `PASS` (`7/7` files, `13/13` tests, `0` vulns) | `633ms`, `GW_TSC=0 GW_TEST=0 GW_AUD=0` |
| AtCoder Verifier (`tsc` + `vitest` + `audit`, `task-1857`) | `PASS` (`4/4` files, `16/16` tests, `0` vulns) | `628ms`, `AC_BLD=0 AC_TEST=0 AC_AUD=0` |
| Backend & Frontend `npm audit --audit-level=high` (`task-1857`) | `PASS` (`0` vulnerabilities) | `BE_AUD=0 FE_AUD=0` |
