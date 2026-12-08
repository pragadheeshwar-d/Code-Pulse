# CodePulse — Target Hosting Architecture & Database Evaluation

**Target Frontend:** Vercel (`https://codepulse.vercel.app`)  
**Target Backend + Database:** Instabox.sh Debian Linux Machine (4 vCPU, 8 GiB RAM, 20 GiB Storage)

---

## 1. Architecture Overview

```mermaid
flowchart LR
    User["User Browser"] -->|HTTPS| Vercel["Vercel CDN\nhttps://codepulse.vercel.app\nReact + Vite SPA"]
    User -->|HTTPS REST + Bearer/Cookie\nCORS: codepulse.vercel.app| Nginx["Nginx Reverse Proxy\nTLS 1.2/1.3 (Let's Encrypt / Instabox TLS)"]
    Nginx -->|HTTP 127.0.0.1:5000| Node["Node.js LTS + Express API\nPM2 / systemd\n(Auth, Sync, Collectors, Practice Hub)"]
    Node -->|node:sqlite WAL mode| SQLite[("Persistent SQLite DB\n/var/lib/codepulse/codetrack.sqlite")]
    Node -->|node-cron\n30m eval / 12h default| Sync["Background Sync & Maintenance"]
    Node -->|HTTPS APIs| Ext["External Platforms\nLeetCode, CodeChef, GFG,\nCodeforces, AtCoder, GitHub, Brevo, Google OAuth"]
```

---

## 2. Frontend Architecture (Vercel)

- **Platform:** Vercel (Static SPA Hosting)
- **Expected URL:** `https://codepulse.vercel.app`
- **Framework:** React 18 (`^18.3.1` in `frontend/package.json`) + Vite 6 (`^6.1.0`) + TypeScript.
- **API Communication:**
  - Single centralized API client ([`frontend/src/services/api.ts`](file:///d:/Progress%20Tracker/frontend/src/services/api.ts)) and Better Auth client ([`frontend/src/lib/auth-client.ts`](file:///d:/Progress%20Tracker/frontend/src/lib/auth-client.ts)).
  - Configured exclusively via Vercel build-time environment variable:
    - `VITE_API_BASE_URL=https://<verified-backend-hostname>/api`
  - **No Vercel `/api/*` proxy rewrite** in production: Vercel Hobby rewrites have short serverless timeouts (~10s) that can prematurely terminate `/api/sync` or `/api/practice/catalog/sync`. Direct HTTPS calls from `codepulse.vercel.app` to the backend with strict CORS are faster and avoid proxy timeouts.
  - Only SPA fallback rewrite (`"source": "/(.*)", "destination": "/index.html"`) remains in `frontend/vercel.json`.
  - No backend secrets in `VITE_*` variables.

---

## 3. Backend Architecture (Instabox.sh Debian Linux)

- **OS:** Debian Linux (4 vCPU, 8 GiB RAM, 20 GiB disk — starting capacity).
- **Runtime:** Node.js 22 LTS (supports built-in `node:sqlite` `DatabaseSync` natively with zero native C++ compilation).
- **Framework:** Existing Express backend (`backend/src/app.ts`, `backend/src/server.ts`), reconciled with all Worker features.
- **Process Management:** `systemd` service (`codepulse-backend.service`) or PM2 running under a dedicated non-root `codepulse` system user, with `Restart=always` and `SIGTERM` graceful shutdown (stops `node-cron`, closes HTTP server, closes SQLite WAL cleanly).
- **Health Endpoints:**
  - `GET /health` and `GET /api/health` returning `{ status: 'ok', service: 'codepulse-backend', timestamp, uptime, version }` without exposing secrets, paths, or internal host details.
- **Reverse Proxy & Security:**
  - Nginx listening on `80/443`, proxying to `127.0.0.1:5000` with `proxy_read_timeout 120s` (for multi-platform syncs), `X-Forwarded-For`, `X-Forwarded-Proto`, and TLS.
  - `helmet`, strict `cors` allowlisting `https://codepulse.vercel.app`, `express-rate-limit`, `1mb` body limit, and production error sanitization (no stack traces).

---

## 4. Database Evaluation: SQLite vs. PostgreSQL

| Criterion | SQLite (`node:sqlite` WAL Mode) | PostgreSQL |
|---|---|---|
| **SQL Compatibility with D1** | **100% native.** Cloudflare D1 *is* SQLite. All 31 tables, 11 migrations, `PRAGMA`, `datetime('now', ...)`, `INSERT OR IGNORE`, and `ON CONFLICT` work unchanged. | **Low.** Requires rewriting 11 migrations, all `schema.ts` DDL, and every query across 7 services (`?` → `$1`, `datetime` → `INTERVAL`, `INSERT OR IGNORE` → `ON CONFLICT DO NOTHING`). |
| **Index Support** | Full B-tree, composite, partial (`WHERE is_verified = 1`), and expression (`LOWER(slug)`) indexes. | Full B-tree, partial, expression, GIN/GiST. |
| **Transactions & Foreign Keys** | ACID transactions (`BEGIN IMMEDIATE`), `PRAGMA foreign_keys = ON`. | Full MVCC ACID transactions and foreign keys. |
| **Concurrent Reads & Writes** | **WAL mode** allows unlimited concurrent readers alongside a writer; `busy_timeout = 10000` serializes concurrent writes cleanly. | Full concurrent row-level locking for multi-writer workloads. |
| **Multi-User Isolation** | Enforced via `user_id` scoping in queries + unique constraints (identical to D1). | Same, plus optional Row-Level Security. |
| **Backup & Restoration** | Single-file atomic online backup (`sqlite3 db ".backup ..."` or `VACUUM INTO`). Instant restore. | `pg_dump` / `pg_restore` or WAL archiving. |
| **Database Growth & Maintenance** | Easily handles millions of rows in <1–2 GiB on 20 GiB disk; `maintenance.ts` prunes old logs/snapshots daily. | Better for >50 GiB or multi-server clusters, but adds daemon RAM/disk overhead. |
| **Migration Complexity** | **Minimal & lowest risk.** Direct D1 SQL/data import + existing `backend/` data layer. | **High & error-prone.** Full DAL rewrite + async `pg` driver migration. |

### Database Decision: **SQLite (`node:sqlite` `DatabaseSync` in WAL Mode)**
SQLite in WAL mode is the **safest, most reliable, and lowest-risk choice** for CodePulse on a single Instabox.sh Debian Linux machine:
- Eliminates SQL dialect translation bugs between D1 and production.
- Leverages the existing, tested `backend/src/db/database.ts` and `backend/tests/database.concurrency.test.ts`.
- Consumes minimal RAM/disk on the 8 GiB / 20 GiB VM, leaving headroom for Node.js, Nginx, and platform sync bursts.

---

## 5. Free Domain & HTTPS Feasibility

> **Important:** Instabox.sh networking capabilities (whether the VM has a dedicated static public IPv4, open ports 80/443, or a built-in proxy hostname like `*.instabox.tech` / `*.instabox.sh`) **must be verified** on the provisioned VM before selecting the final option.

| Option | Requirements | Pros | Cons / Risks |
|---|---|---|---|
| **1. Instabox-provided HTTPS Hostname** | Instabox.sh exposes port 5000/80 via its own HTTPS proxy (similar to the `*.instabox.tech` URL seen in `frontend/vercel.json`). | Zero DNS/Certbot setup; instant HTTPS. | Must verify: no auth-wall/interstitial page, no auto-pause, supports `Authorization` & `Set-Cookie`, stable URL across reboots. |
| **2. Free Dynamic DNS + Let's Encrypt** | VM has a public IPv4 + inbound ports 80 & 443 open. | Free permanent subdomain (e.g., **DuckDNS** `<name>.duckdns.org` or **FreeDNS**); standard Nginx + Certbot TLS (`https://<name>.duckdns.org`). | Requires public IPv4 and ports 80/443 open; if IP changes, a 5-minute cron updates DuckDNS. |
| **3. Cloudflare Tunnel (`cloudflared`)** | Outbound HTTPS from VM (works even behind NAT/CGNAT with no open ports). | Zero open inbound ports; DDoS protection; free TLS. | Named production tunnels require a domain on Cloudflare DNS; quick-tunnels (`*.trycloudflare.com`) change URL on restart and are **not** suitable for production. |

**Recommended Priority:** Verify Instabox.sh VM networking first → if public IPv4 + ports 80/443 are available, use **Option 2 (DuckDNS + Nginx + Let's Encrypt)** or a custom domain for full control; if Instabox provides a clean, non-sleeping HTTPS endpoint, **Option 1** is viable; if behind NAT without public IP, use **Option 3 (Named Cloudflare Tunnel)**.
