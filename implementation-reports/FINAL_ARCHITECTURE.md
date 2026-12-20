# Final Architecture — CodePulse (Option B: Active-Passive + Shared Neon)

```mermaid
flowchart LR
  Client["React 18 SPA (Vercel)"] -->|"PrimaryDiscoveryManager (/health/ready)"| A["Server A: codepulse (NODE_ROLE=primary)"]
  Client -.->|"Failover"| B["Server B: codepulse1 (NODE_ROLE=standby)"]
  A -->|"pg.Pool + FOR UPDATE Fencing"| Neon["Neon PostgreSQL (Authoritative DB)"]
  B -.->|"Read-Only / Standby"| Neon
  A -->|"Non-authoritative Read Cache"| CacheA["Local SQLite ReadCache"]
```
