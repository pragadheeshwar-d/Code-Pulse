# CodePulse Two-Server Cool-Down Alternation Architecture

## 1. System Topology

```mermaid
flowchart TB
  Users["CodePulse Users (HTTPS)"] --> Vercel["Vercel Frontend (React + Vite)"]
  Vercel --> GW["Cloudflare Gateway Worker"]
  GW <--> DO["RoutingCoordinatorDO (Durable Object + Cron + Alarm)"]
  GW -->|"Active"| A["InstaBox Server A (codepulse)"]
  GW -->|"Standby / Failover"| B["InstaBox Server B (codepulse1)"]
  A --> Neon["Neon PostgreSQL (Single Source of Truth)"]
  B --> Neon
```

## 2. Scheduled Rotation & Automatic Failover

```mermaid
sequenceDiagram
  participant Client
  participant Gateway as Cloudflare Gateway
  participant DO as RoutingCoordinatorDO
  participant A as Server A (codepulse)
  participant B as Server B (codepulse1)

  Client->>Gateway: GET /api/stats
  Gateway->>DO: selectTarget()
  DO-->>Gateway: Server A (epoch N)
  Gateway->>A: Signed Proxy Request
  A-->>Gateway: 503 / Network Error
  Gateway->>DO: reportFailure(A, epoch N)
  DO->>B: GET /health/ready
  B-->>DO: 200 OK
  DO-->>Gateway: Switched to Server B (epoch N+1)
  Gateway->>B: Safe Retry (GET / Idempotent)
  B-->>Client: 200 OK
```

## 3. Sync Job Recovery Across Servers

```mermaid
flowchart LR
  S1["Server A claims job (lease=120s, gen=1)"] --> Crash["Server A enters cooldown / SIGKILL"]
  Crash --> Expire["Lease expires (lease_expires_at < NOW())"]
  Expire --> Loop["Server B periodic recovery loop (60s)"]
  Loop --> Claim["Server B claims job (gen=2, worker=codepulse1)"]
  Claim --> Fence["Stale gen=1 writes rejected by FOR UPDATE fencing"]
```
