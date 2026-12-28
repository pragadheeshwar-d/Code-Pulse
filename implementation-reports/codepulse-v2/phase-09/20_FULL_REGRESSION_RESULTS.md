# Phase 9 — Full Regression Results (After Final Source Changes)

| Suite / Package | Command | Result | Details |
|---|---|---|---|
| Backend Full Regression Pass 1 | `npm test` | **PASS** (`exit 0`) | `40` test files, `189` tests passed (`213.38s`) — `evidence/backend-test-run1.log` |
| Backend Full Regression Pass 2 | `npm test` | **PASS** (`exit 0`) | `40` test files, `189` tests passed (`283.27s`) — `evidence/backend-test-run2.log` |
| Backend Build | `npm run build` | **PASS** (`exit 0`) | `tsc` clean |
| Gateway Worker | `npm run typecheck && npm test` | **PASS** (`exit 0`) | `8` test files, `17` tests passed (`743ms`) |
| AtCoder Verifier | `npm run build && npm test` | **PASS** (`exit 0`) | `4` test files, `16` tests passed (`646ms`) |
| Frontend Typecheck & Build | `npx tsc --noEmit && npm run build` | **PASS** (`exit 0`) | `vite build` (`5.52s`), entry JS `139.68 kB` (`41.46 kB` gzip) |
| Playwright Browser E2E + A11y + Responsive | `node e2e/run-e2e.mjs` | **PASS** (`exit 0`) | `6` tests passed (`1.7m`): Student, Professor, Super Admin, MFA, Phase 8 Ops, Phase 9 `axe-core` + `320px`–`1920px` |
| Dependency Security Audits | `npm audit --audit-level=high` | **PASS** (`exit 0`) | `0` vulnerabilities across `backend`, `frontend`, `gateway-worker`, and `services/atcoder-verifier` |
