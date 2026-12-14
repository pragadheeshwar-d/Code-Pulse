# InstaBox Three-Node Memory Cluster — Staging Deployment Guide (All-Instabox.sh)

> **IMPORTANT:** Do not execute deployment, push to GitHub, or modify production databases without explicit approval.

---

## 1. Topology & Bind Addresses (All Three Machines on Instabox.sh)

| Machine | Platform | Role | `MEMORY_HOST` | `MEMORY_PORT` | Persistent DB Path |
|---|---|---|---|---|---|
| **Machine A** | Instabox.sh (`codepulse`) | InstaBox Server 1 + Memory Node A | `0.0.0.0` | `5101` | `/data/memory/node-a.sqlite` |
| **Machine B** | Instabox.sh (`codepulse1`) | InstaBox Server 2 + Memory Node B | `0.0.0.0` | `5101` | `/data/memory/node-b.sqlite` |
| **Machine C** | Instabox.sh (`codepulse2`) | InstaBox Server 3 + Memory Node C | `0.0.0.0` | `5101` | `/data/memory/node-c.sqlite` |

- Verified Instabox.sh behavior (from `INSTABOX_DEPLOYMENT_GUIDE.md`):
  - `/data` and `/data/home` persist across machine pauses, stops, and restarts.
  - `instabox port publish <machine-name> 5101` exposes internal port `5101` via a managed public **HTTPS** proxy URL.
  - SQLite files are never exposed publicly.

---

## 2. Directory & Permission Setup (All 3 Machines)

```bash
sudo mkdir -p /data/memory/backups
sudo chown -R $USER:$USER /data/memory
chmod 700 /data/memory
chmod 700 /data/memory/backups
```

---

## 3. Secrets Generation (64 Hex Characters = 32 Bytes)

Generate **three independent** 32-byte (64-hex-character) secrets:

```bash
openssl rand -hex 32   # -> MEMORY_API_KEY
openssl rand -hex 32   # -> CLUSTER_SECRET
openssl rand -hex 32   # -> BACKUP_ENCRYPTION_KEY (64 hex chars / 32 bytes)
```

Store in `/data/memory/.env` with `chmod 600 /data/memory/.env`.

---

## 4. Node-Specific Environment Files

### Machine A (`/data/memory/.env`)
```ini
NODE_ENV=production
MEMORY_NODE_ID=node-a
MEMORY_HOST=0.0.0.0
MEMORY_PORT=5101
MEMORY_DB_PATH=/data/memory/node-a.sqlite
MEMORY_PEERS=node-b=https://<machine-b-instabox-url>,node-c=https://<machine-c-instabox-url>
MEMORY_API_KEY=<64-hex-api-key>
CLUSTER_SECRET=<64-hex-cluster-secret>
BACKUP_ENCRYPTION_KEY=<64-hex-backup-key>
```

### Machine B (`/data/memory/.env`)
```ini
NODE_ENV=production
MEMORY_NODE_ID=node-b
MEMORY_HOST=0.0.0.0
MEMORY_PORT=5101
MEMORY_DB_PATH=/data/memory/node-b.sqlite
MEMORY_PEERS=node-a=https://<machine-a-instabox-url>,node-c=https://<machine-c-instabox-url>
MEMORY_API_KEY=<64-hex-api-key>
CLUSTER_SECRET=<64-hex-cluster-secret>
BACKUP_ENCRYPTION_KEY=<64-hex-backup-key>
```

### Machine C (`/data/memory/.env`)
```ini
NODE_ENV=production
MEMORY_NODE_ID=node-c
MEMORY_HOST=0.0.0.0
MEMORY_PORT=5101
MEMORY_DB_PATH=/data/memory/node-c.sqlite
MEMORY_PEERS=node-a=https://<machine-a-instabox-url>,node-b=https://<machine-b-instabox-url>
MEMORY_API_KEY=<64-hex-api-key>
CLUSTER_SECRET=<64-hex-cluster-secret>
BACKUP_ENCRYPTION_KEY=<64-hex-backup-key>
```

---

## 5. HTTPS Port Publishing (All 3 Machines)

```bash
instabox port publish codepulse 5101
instabox port publish codepulse1 5101
instabox port publish codepulse2 5101
```

---

## 6. Systemd Service (All 3 Machines: `/etc/systemd/system/instabox-memory.service`)

```ini
[Unit]
Description=InstaBox Distributed Memory Node
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=/data/home/codepulse/services/memory-node
EnvironmentFile=/data/memory/.env
ExecStart=/usr/bin/node dist/server.js
Restart=always
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=15
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
```

Enable & start on each machine:
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now instabox-memory
sudo journalctl -u instabox-memory -f
```

---

## 7. Quorum, Failover & Provider-Wide Outage Behavior

- **2-of-3 Quorum**: Any one machine can be unavailable while the remaining two continue accepting writes.
- **Single Surviving Node**: If two machines are unavailable, the single surviving node rejects quorum writes (`503 QUORUM_UNAVAILABLE`) and serves safe local reads via `GET /memory/read?allowStale=true`.
- **Provider-Wide Instabox.sh Outage**: If all three Instabox.sh instances go offline simultaneously, the cluster is unavailable until Instabox.sh restores the VMs. Persistent `/data/memory/*.sqlite` volumes survive restarts; if a VM is permanently lost, restore from the independent off-machine encrypted backups.

---

## 8. Independent Encrypted Off-Machine Backups

```bash
# 1. Create consistent snapshot + SHA-256
node scripts/backup-memory.mjs backup /data/memory/node-a.sqlite /data/memory/backups

# 2. Encrypt with BACKUP_ENCRYPTION_KEY and ship to external object storage (e.g., S3 / Cloudflare R2 / Backblaze B2)
# rclone copy /data/memory/backups/*.enc* external-remote:instabox-memory-backups/ --min-age 1m

# 3. Restore onto a clean node
sudo systemctl stop instabox-memory
# Decrypt with decryptBackupFile(), verify SHA-256 + PRAGMA integrity_check, copy to MEMORY_DB_PATH
sudo systemctl start instabox-memory
```

---

## 9. Confirmed Infrastructure
- **Machine A**: `codepulse`
- **Machine B**: `codepulse1`
- **Machine C**: `codepulse2`
- **Backup Target**: Cloudflare R2 (10 GB free tier, \$0 egress)
