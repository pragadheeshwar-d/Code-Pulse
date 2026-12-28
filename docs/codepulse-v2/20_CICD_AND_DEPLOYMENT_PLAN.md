# 20 — CI/CD and Deployment Plan

## 1. Standardized Runtime & Pipelines
- **Node.js Runtime**: Standardize on **Node.js `22.x` LTS** (matching `.nvmrc` and GitHub Actions; do not adopt the audit machine's `v26.15.1`).
- **PR Validation (`ci.yml`)**: Typecheck, lint, `backend` unit + isolated PG integration + two-server tests, `frontend` build, `services/atcoder-verifier` tests, and approved router tests.
- **Security (`security.yml`)**: `npm audit --omit=dev --audit-level=high` (must pass `exit 0`), secret scan, and SAST.
- **Rolling Two-Server Deployment (`deploy.yml`)**:

```mermaid
flowchart LR
  Gate["CI + Security Gate Passed\n& Explicit Manual Approval"] --> Mig["Additive Backward-Compatible\nPG Migrations"]
  Mig --> B["Deploy Standby Server B (codepulse1)\n& Verify /health/ready"]
  B --> Switch["Router Switches Active Traffic -> B"]
  Switch --> A["Drain & Deploy Server A (codepulse)\n& Verify /health/ready"]
  A --> FE["Deploy Vercel Frontend"]
```
