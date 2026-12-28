# 20 — Code Quality Audit

## 1. Static Metrics

| Scope | Files | `: any` / `as any` | `TODO`/`FIXME` | `console.log()` |
|---|---:|---:|---:|---:|
| `backend/src` | 67 | 304 | 0 | 31 |
| `frontend/src` | 79 | 139 | 0 | 0 |

## 2. Technical Quality Observations

- **Type Safety**: 443 total `any` usages across `backend/src` (304) and `frontend/src` (139), particularly in DB row mapping (`as any`) and Better Auth client wrappers.
- **Oversized Route Files**: `settings.routes.ts` (1,502 lines), `portal.routes.ts` (1,354 lines), `api.routes.ts` (908 lines), and `frontend/src/App.tsx` (1,433 lines) mix routing, validation, and direct SQL/business logic.
- **Dead / Legacy Files**: `backend/src/replication/*` (5 files), `backend/src/db/ownership*.ts`, `backend/src/db/replication*.ts`, `backend/src/db/turso.ts`, `backend/src/services/memoryClient.ts`, `frontend/src/services/primaryDiscovery.ts`, `gateway-worker/`, `services/failover-*`, `services/memory-node/`, `scratch/`, `foodbridge_paragraphs_dump.txt`.
