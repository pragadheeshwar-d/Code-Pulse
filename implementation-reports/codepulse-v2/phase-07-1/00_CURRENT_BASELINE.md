# Phase 7.1 — Current Baseline

- **Runtime**: Node.js `v26.15.1`, npm `11.21.3`, Git `2.56.1.windows.2`
- **Base Commit**: `300dbf0` (`main`, dirty working tree preserved across Phases 1–7.1)
- **Migrations**: `001` through `019_phase7_super_admin_and_audit`
- **Playwright**: Installed `@playwright/test` (`1.66.1`) + Chromium (`chromium-1260`) in `frontend/`
- **Run Time Variance Investigation (`1999.07s` vs `219.40s` in Phase 7)**:
  - Phase 7 Pass 1 (`1999.07s`) spent `1360.30s` (`73%`) in module `import` due to cold Vite/TypeScript module transforms on external drive `E:\` while embedded-postgres/dev daemons competed for I/O.
  - Subsequent warm-cache runs (`219.40s` in Phase 7 Pass 2 and `260.55s` in Phase 7.1 Pass 1) spent only `10%–12%` in `import` and `87%–90%` in actual test execution.
