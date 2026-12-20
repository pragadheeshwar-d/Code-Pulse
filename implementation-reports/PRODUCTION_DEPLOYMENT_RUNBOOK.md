# CodePulse — Final Production Runbook & Demo Guide

## 1. Live Production Infrastructure
- **Frontend (Vercel)**: `https://codepulse-tracker.vercel.app`
- **Server A (Primary — `codepulse`)**: `https://5000-agre7msxrcxknqzzduw3xatolm.instabox.tech`
- **Server B (Standby — `codepulse1`)**: `https://5000-agrggxims3std4aztn4zclmmly.instabox.tech`
- **Database**: Shared Neon PostgreSQL (`001`–`008` applied)
- **Current Deployed Commit**: `0c0eaf18b5a5a222c55a6d68e9501a77c6d9c485`

## 2. InstaBox Runtime & Cooldown (Provider-Verified)
- **`maxRunMinutes`**: `120` (2 hours per active run)
- **`autoSuspendAfterSeconds`**: `1800` (30 minutes inactivity)
- **`processesPreserved`**: `true`, **`persistentDiskGiB`**: `20` (`/data`)
- **Manual Startup**: Start suspended standby machine from InstaBox dashboard/CLI before promoting.

## 3. Health Verification Commands
```bash
curl -s https://5000-agre7msxrcxknqzzduw3xatolm.instabox.tech/health/ready
curl -s https://5000-agre7msxrcxknqzzduw3xatolm.instabox.tech/health/ownership
curl -s https://5000-agrggxims3std4aztn4zclmmly.instabox.tech/health/ready
```

## 4. Safe Manual Failover (Server A -> Server B)
1. Start `codepulse1` on InstaBox if suspended.
2. Acquire/transfer ownership in Neon (`transferPostgresOwnership` / `acquirePostgresOwnership`).
3. Update Server B `.env`: `NODE_ROLE=primary`, `NODE_ID=codepulse1`, `ENABLE_AUTO_SYNC=true`, `REPLICATION_LEADERSHIP_EPOCH=<newEpoch>`, and restart `node dist/server.js`.
4. Verify `GET /health/ready` on Server B returns `200` with `role: "primary"` and `leaseValid: true`.

## 5. Neon Post-Demo Free-Tier Optimization
After the professor demo, set `OWNERSHIP_IDLE_SUSPEND_MS=120000` in Server A `.env` and restart so Neon can auto-suspend during genuine inactivity.

## 6. Professor Demo Checklist
1. Open `https://codepulse-tracker.vercel.app` and sign in.
2. Show Dashboard overview, connected platforms, difficulty/activity charts, and Leaderboard (`/api/leaderboard/global`).
3. Click **Sync** (`POST /api/sync` -> `202 Accepted` + background job polling).
4. Explain shared Neon PostgreSQL + Active-Passive `FOR UPDATE` fencing + `503 STANDBY_READ_ONLY` on Server B.
