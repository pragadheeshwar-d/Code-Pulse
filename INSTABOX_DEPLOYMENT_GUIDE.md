# CodePulse — Instabox.sh Deployment Guide

**Target Platform:** Instabox.sh Firecracker Debian Linux micro-VM (4 vCPU, 8 GiB RAM, 20 GiB disk)  
**Note:** Prepared for deployment readiness. **Do not execute deployment until explicitly approved.**

---

## 1. Verified Instabox.sh Platform Capabilities

- **OS & Runtime:** Debian Linux with `sudo` access and Node.js (supports Node.js 22+ LTS with built-in `node:sqlite`).
- **Persistent Storage:** `/data` and `/data/home` persist across machine pauses, stops, and restarts. Store the SQLite database at `/data/codepulse/codetrack.sqlite`.
- **Networking & HTTPS:** Instabox.sh does not assign a static raw IPv4 with arbitrary inbound ports; instead, `instabox port publish <machine-name> <port>` exposes an internal port via a managed public **HTTPS** proxy URL.
- **Port Binding:** Backend binds `0.0.0.0` using `process.env.PORT || 5000` ([`backend/src/server.ts`](file:///d:/Progress%20Tracker/backend/src/server.ts)).
- **Auto-Pause Consideration:** Instabox.sh micro-VMs auto-pause after ~30 minutes of idle time and wake sub-secondly on HTTP/SSH traffic. While `node-cron` runs whenever the VM is active, an external 12-hour/30-minute HTTP health ping (e.g., GitHub Actions cron or UptimeRobot hitting `/health`) ensures the VM wakes for scheduled syncs if idle.

---

## 2. Deployment Steps (Post-Approval)

### 1. Prepare Persistent Storage & Environment on Instabox.sh
```bash
sudo mkdir -p /data/codepulse/backups
sudo chown -R $USER:$USER /data/codepulse
```

### 2. Install Dependencies & Build Backend
```bash
cd /data/home/codepulse/backend
npm ci
npm run build
```

### 3. Initialize / Migrate Database
```bash
# Fresh schema initialization (or run migrate-d1-to-sqlite.mjs with exported D1 data)
DATABASE_PATH=/data/codepulse/codetrack.sqlite node ../database/migrations/migrate.js
```

### 4. Configure Process Manager (`systemd` or PM2)
Example `systemd` unit (`/etc/systemd/system/codepulse-backend.service`):
```ini
[Unit]
Description=CodePulse Node.js Backend
After=network.target

[Service]
Type=simple
WorkingDirectory=/data/home/codepulse/backend
EnvironmentFile=/data/codepulse/.env
ExecStart=/usr/bin/node dist/server.js
Restart=always
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=15

[Install]
WantedBy=multi-user.target
```

### 5. Publish Port for Public HTTPS Endpoint
```bash
instabox port publish Codepulse 5000
```
Use the resulting `https://...` URL for `BETTER_AUTH_URL`, `BACKEND_URL`, Google OAuth redirect URI, and Vercel's `VITE_API_BASE_URL` (with `/api` appended).

### 6. Automated Backups (Linux `cron`)
```cron
0 4 * * * cd /data/home/codepulse && DATABASE_PATH=/data/codepulse/codetrack.sqlite node scripts/backup-sqlite.mjs --out /data/codepulse/backups --keep 14 >> /data/codepulse/backups/backup.log 2>&1
```
