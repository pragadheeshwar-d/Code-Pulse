# Phase 7.1 — Full Regression Results (After Final Fixes)

| Suite / Check | Result | Timing / Details |
|---|---|---|
| Backend Regression Pass 1 (`task-1649`) | `PASS` (`37/37` files, `181/181` tests, `RUN1_EXIT=0`) | `260.55s` (`tests 87%, import 12%`) |
| Backend Regression Pass 2 (`task-1655`) | `PASS` (`37/37` files, `181/181` tests, `RUN2_EXIT=0`) | `262.23s` (`tests 87%, import 13%`) |
| Playwright Browser E2E (`task-1642`) | `PASS` (`3/3` tests, `exit 0`) | `1.3m` (Chromium against isolated PG + BE + FE) |
| Backend Build (`tsc`, `task-1648`) | `PASS` (`exit 0`) | `BE_BLD=0` |
| Frontend Typecheck & Build (`task-1648`) | `PASS` (`exit 0`, `2,337` modules in `10.37s`) | `FE_TSC=0 FE_BLD=0` |
| Gateway Worker (`tsc` + `vitest` + `audit`, `task-1648`) | `PASS` (`7/7` files, `13/13` tests, `0` vulns) | `1.09s`, `GW_TSC=0 GW_TEST=0 GW_AUD=0` |
| AtCoder Verifier (`tsc` + `vitest` + `audit`, `task-1648`) | `PASS` (`4/4` files, `16/16` tests, `0` vulns) | `3.53s`, `AC_BLD=0 AC_TEST=0 AC_AUD=0` |
| Backend & Frontend `npm audit --audit-level=high` (`task-1648`) | `PASS` (`0` vulnerabilities) | `BE_AUD=0 FE_AUD=0` |
