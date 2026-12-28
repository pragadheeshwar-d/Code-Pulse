# 21 — Observability and Disaster Recovery

## 1. Monitoring Without Waking Neon
- **Router Liveness**: Probe `/health/live` (zero DB queries) for routine uptime checks; probe `/health/ready` (DB `SELECT 1`) only on startup, rotation, or failover.
- **Metrics**: Track active/standby server identity, rotation history, HTTP 5xx/latency, `pg.Pool` utilization, `sync_jobs` queue depth/failures/expired leases, L1/L2 cache hit ratio, collector failures, and `unhandledRejection` counts.
- **Provider vs. App Metrics**: Distinguish Neon/InstaBox/Vercel dashboard metrics from in-app `runtimeMetrics.ts` counters.

## 2. Disaster Recovery & Backups
- **Structured Logging**: JSON logs with `X-Request-Id` and strict redaction of `Authorization`, `Cookie`, tokens, and `DATABASE_URL`.
- **Backups**: Automated scheduled `pg_dump` (encrypted) + Neon point-in-time recovery (PITR, per Neon plan) + quarterly isolated restore verification.
- **Target Objectives (Proposed)**: **RPO <= 24 hours** (daily backup; <= 1h with Neon PITR), **RTO <= 30 minutes** (failover to standby < 60s; DB restore <= 30m).
