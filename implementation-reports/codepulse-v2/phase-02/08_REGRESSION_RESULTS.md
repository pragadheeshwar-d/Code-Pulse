# 08 — Regression Results (Phase 1 Residual + Phase 2)

| Package / Suite | Command | Exit Code | Files / Tests | Passed | Failed | Skipped | Unhandled Errors | Evidence |
|---|---|---|---|---:|---:|---:|---:|---|
| **Backend Build** | `npm run build` (`tsc`) | `0` | — | — | 0 | — | 0 | `evidence/backend-build.log` |
| **Backend Tests (Run 1)** | `npm test` (`vitest@5.1.2`) | **`0`** | 32 files / 156 tests | **156** | 0 | 0 | **0** | `evidence/backend-test-run1.log` |
| **Backend Tests (Run 2)** | `npm test` (`vitest@5.1.2`) | **`0`** | 32 files / 156 tests | **156** | 0 | 0 | **0** | `evidence/backend-test-run2.log` |
| **Frontend Typecheck & Build** | `npx tsc --noEmit && npm run build` | `0` | 2323 modules | — | 0 | — | 0 | — |
| **Gateway Worker** | `npm run typecheck && npm test` | **`0`** | 7 files / 13 tests | **13** | 0 | 0 | 0 | — |
| **AtCoder Verifier** | `npm run build && npm test` | **`0`** | 4 files / 16 tests | **16** | 0 | 0 | 0 | — |
| **Dependency Audits** | `npm audit` (backend, frontend, gateway, verifier) | **`0`** | All 4 packages | — | **0 vulns** | — | — | `evidence/backend-audit.json` |
