# 16 — Infrastructure and Deployment Audit

## 1. Vercel Frontend (`vercel.json`, `frontend/vercel.json`)

- **SPA Routing**: Rewrites `/(.*) -> /index.html` cleanly.
- **Security Headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- **API Base URL**: Configured via `VITE_API_BASE_URL` (with `VITE_API_URL` fallback).
- **Issue**: Duplicate `vercel.json` at both repo root and `frontend/vercel.json`.

## 2. InstaBox Backend (`backend/src/server.ts`, `backend/.env.example`)

- **Build & Start**: `npm run build` (`tsc`) -> `node dist/server.js`.
- **Health Probes**: `/health`, `/health/live`, `/health/ready`, `/health/database`, `/health/cache`.
- **Graceful Shutdown**: `SIGINT`/`SIGTERM` sets draining flag, stops recovery loop & auto-sync, closes HTTP server with 10s force timeout, disconnects `pg.Pool`.
- **Defect (P0/P1)**: Root `.env.example` still specifies `DEPLOYMENT_MODE=active-active`, `NODE_ROLE=active`, `GATEWAY_ORIGIN_SECRET=`, `DATABASE_PATH=./data/codetrack.sqlite`, contradicting `backend/.env.example` and `server.ts`.

## 3. Neon PostgreSQL (`backend/src/db/adapter/postgres.adapter.ts`)

- **TLS**: Automatically enabled for `sslmode=require` or `.neon.tech` hosts (`rejectUnauthorized: true` by default).
- **Pooling**: `pg.Pool` with `max: 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 5000`, `statement_timeout: 10000`.
- **Migrations**: Advisory-locked (`84729103`), forward-only `001`–`013`.
- **Backup/Recovery**: Manual `pg_dump` documented in `docs/PRODUCTION_RUNBOOK.md`; no automated Neon backup script.
