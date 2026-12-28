# 04 — Dependency Security Remediation (`F-004`)

- **Upgraded Packages**:
  - `backend/package.json` & `backend/package-lock.json`: `better-auth` upgraded from `1.7.7` to `^1.7.32`.
  - `frontend/package.json` & `frontend/package-lock.json`: `better-auth` upgraded from `1.7.7` to `^1.7.32`.
- **Audit Results**:
  - `frontend`: `npm audit --omit=dev --audit-level=high` -> **`0 vulnerabilities` (`exit 0`)**.
  - `services/atcoder-verifier`: `npm audit --omit=dev --audit-level=high` -> **`0 vulnerabilities` (`exit 0`)**.
  - `backend`: `better-auth` High CVE is **resolved**. Remaining advisories are dev-dependency `vitest@^3.2.7` (`tinypool` critical, `@vitest/mocker` moderate) and `node-cron@^3.0.3` (`uuid` moderate; `--audit-level=high` exits `1` due to `vitest`/`tinypool` in `node_modules` because `vitest` 5.x is a breaking major upgrade).
