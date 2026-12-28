# Phase 7.1 — Playwright Setup

- **Package**: `@playwright/test` installed in `frontend/package.json` (`devDependencies`)
- **Browser**: Chromium (`chromium-1260`) installed via `npx playwright install chromium`
- **Configuration**: `frontend/playwright.config.ts` (`reducedMotion: 'reduce'`, `workers: 1`, `trace: 'retain-on-failure'`, `screenshot: 'only-on-failure'`)
- **Isolated E2E Harness**: `frontend/e2e/run-e2e.mjs` launches:
  1. Isolated `embedded-postgres` on random local port in `os.tmpdir()`
  2. Real `backend/dist/server.js` (`127.0.0.1:5055`, `DB_DIALECT=postgres`, `ENABLE_AUTO_SYNC=false`)
  3. Real Vite frontend (`127.0.0.1:5175`, `VITE_PROXY_TARGET=http://127.0.0.1:5055` in `frontend/vite.config.ts`)
- **Result**: `3 passed (1.3m)`, `exit 0` (`frontend/e2e/codepulse-v2.spec.ts`).
