# 11 — Two-Server Architecture (Active–Standby Alternation)

## 1. Approved V2 Topology

```mermaid
flowchart TB
  Users["Users"] --> FE["Vercel Frontend (React + Vite)"]
  FE -->|"HTTPS (VITE_API_BASE_URL)"| Router["Stable API Router\n(Pending User Approval: CF Worker / Vercel / Other)"]
  Router -->|"Active Traffic"| A["InstaBox Server A (codepulse)\nNode.js + Express + Better Auth"]
  Router -.->|"Standby / Draining / Cooldown"| B["InstaBox Server B (codepulse1)\nNode.js + Express + Better Auth"]
  A -->|"pg.Pool (max=5, TLS)"| DB["Neon PostgreSQL\n(Single Authoritative DB)"]
  B -->|"pg.Pool (max=5, TLS)"| DB
```

## 2. Core Invariants
- **Shared Authoritative DB**: Both servers connect to the same Neon PostgreSQL; **no** SQLite replication, **no** `memory-node` Raft, **no** separate authoritative DBs.
- **Shared Auth & Sessions**: Both servers share `BETTER_AUTH_SECRET`, `JWT_SECRET`, `BETTER_AUTH_URL` (pointing to the stable API router origin for OAuth callbacks), and PostgreSQL `"session"` table—so server switching never logs users out.
- **Operation-Specific Concurrency**: No global DB write lock. Concurrent mutations use PostgreSQL transactions, `pg_advisory_xact_lock`, `sync_jobs` claim tokens/generations, and `request_idempotency` (`X-Idempotency-Key`).
