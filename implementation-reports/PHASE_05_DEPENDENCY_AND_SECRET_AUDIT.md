# Phase 5 Dependency and Secret Audit Report

## 1. Secret Scanning Results (Redacted)
- **Tracked Git Files (`git ls-files`)**: Zero `.env`, `.pem`, or `.key` files are tracked in Git.
- **Tracked Source Scan**: Zero plaintext `JWT_SECRET`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_SECRET`, `BREVO_API_KEY`, `DATABASE_URL=postgres`, or private keys found in tracked source files.
- **Untracked Local Environment Files**: `.env` and `backend/.env` exist locally (properly ignored by `.gitignore`) and contain active development/configured values for `BETTER_AUTH_SECRET`, `JWT_SECRET`, `GOOGLE_CLIENT_SECRET`, and `BREVO_API_KEY`.
  - **Credential Rotation Requirement**: Rotate `BETTER_AUTH_SECRET`, `JWT_SECRET`, `GOOGLE_CLIENT_SECRET`, and `BREVO_API_KEY` before production launch if these local `.env` values were ever shared or used outside local development.
- **Environment Template**: Updated `.env.example` with placeholders for Phase 4/5 pool, sync concurrency, rate-limit, and `ATCODER_VERIFIER_*` settings.

## 2. Dependency Security Audit
- **Local Sandbox Limitation**: Running `npm audit --omit=dev` inside the network-isolated sandbox returned `403 Forbidden` from `https://registry.npmjs.org/-/npm/v1/security/audits/quick` because outbound registry access is blocked in the sandbox.
- **CI Enforcement Configured**: Updated `.github/workflows/security.yml` to run `npm audit --omit=dev --audit-level=high` across `backend`, `frontend`, and `services/atcoder-verifier` on every push, PR, and weekly Sunday schedule, failing the job if any high/critical production vulnerability is detected.
- **Reproducible Lockfiles**: `package-lock.json` files are present and CI workflows use strict `npm ci`.
