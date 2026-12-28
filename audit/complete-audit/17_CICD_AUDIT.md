# 17 — CI/CD Audit

## 1. GitHub Actions Workflows

| Workflow | Trigger | Status / Findings |
|---|---|---|
| `.github/workflows/ci.yml` | `push` / `pull_request` on `master`, `main` | **P1**: Still installs, typechecks, and tests retired `gateway-worker/`! Uses Node `22`. Does not run `frontend` lint or `audit` check. |
| `.github/workflows/deploy.yml` | `workflow_dispatch` (`confirm_release == 'DEPLOY'`) | **P0 — Architecture Conflict**: Named `CodePulse Production Deployment (Rolling Two-Server)`. Deploys `deploy-standby-b` (`codepulse1`), `deploy-gateway` (`gateway-worker` via `wrangler deploy`), and `deploy-primary-a` (`codepulse`). Directly violates single-backend, no-Cloudflare-gateway architecture! |
| `.github/workflows/security.yml` | Weekly cron + `push` / `pull_request` | Runs `npm audit --omit=dev --audit-level=high` on `backend`, `frontend`, `atcoder-verifier` + regex secret scan. **Currently fails** due to `better-auth@^1.7.7` High vulnerability. |
