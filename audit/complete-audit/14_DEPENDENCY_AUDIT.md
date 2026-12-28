# 14 — Dependency Audit

Executed `npm audit --json` across all installed packages (`backend`, `frontend`, `services/atcoder-verifier`). `gateway-worker` and `services/memory-node` have no `node_modules` installed locally.

## 1. Vulnerability Summary

| Package | Info | Low | Moderate | High | Critical | Total | Exit Code |
|---|---:|---:|---:|---:|---:|---:|---:|
| **`backend/`** | 0 | 0 | 3 | 1 | 2 | **6** | `1` |
| **`frontend/`** | 0 | 0 | 0 | 1 | 0 | **1** | `1` |
| **`services/atcoder-verifier/`** | 0 | 0 | 1 | 0 | 2 | **3** | `1` |

## 2. Detailed Findings

### Production Dependencies
- **`better-auth@^1.7.7`** (`backend`, `frontend` — **HIGH**, Direct): *Phone numbers can be claimed before they are verified*. Causes `.github/workflows/security.yml` (`npm audit --omit=dev --audit-level=high`) to fail.
- **`node-cron@^3.0.3`** (`backend` — **MODERATE**, Direct, via `uuid`): *Missing buffer bounds check in v3/v5/v6 when buf is provided*.

### Development / Test Dependencies
- **`vitest@^3.0.5`** (`backend`, `services/atcoder-verifier` — **CRITICAL**, Direct, via `tinypool` & `@vitest/mocker`): *Prototype Pollution Gadget to RCE in `tinypool`*, *Path Traversal / Arbitrary File Read via `@vitest/mocker`*.

## 3. Manifest Observations
- `backend/package.json` lists `@types/pg` and `pg` in `dependencies` (typically `@types/*` belong in `devDependencies`).
- Root `package.json` has `bcryptjs`, `jose`, `zod` in `dependencies` even though application code lives in `backend/` and `frontend/`.
- `gateway-worker/` and `services/memory-node/` are not installed locally, leaving their dependencies unverified at runtime.
