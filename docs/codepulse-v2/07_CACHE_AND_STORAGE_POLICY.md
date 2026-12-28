# 07 — Cache and Storage Policy

## 1. Three-Tier Snapshot-First, Cache-First Architecture

```mermaid
flowchart LR
  UI["React UI"] --> L1["L1: Browser Cache\n(In-Memory Query Cache + IndexedDB)"]
  L1 -->|Miss / Stale| L2["L2: Backend Local Cache\n(Bounded ReadCacheManager + In-Flight Coalescing)"]
  L2 -->|Miss| L3["L3: Neon PostgreSQL\n(Snapshots, Aggregates, Submissions)"]
```

## 2. Tier Policies
- **L1 (Browser)**: Stores personal dashboard summaries, activity heatmaps, public profiles, and course catalogs in IndexedDB/memory with `stale-while-revalidate`, bounded entries, TTL, and `userId` key prefixing. **Cleared completely on logout**. Never stores auth tokens/secrets or sensitive professor/admin bulk student exports.
- **L2 (Backend `ReadCacheManager`)**: Existing `backend/src/db/read-cache.ts` (SQLite local non-authoritative store) upgraded with **max-entry LRU eviction**, **memory/disk bounds**, **permission-aware cache keys** (`role:institutionId:userId:resource`), and **hit/miss metrics**.
- **Cross-Server Cache Correctness**: Because Server A and Server B do not share local L2 caches, mutating sensitive permissions (role change, membership revocation, privacy toggle) increments a lightweight `authz_version` / `cache_epoch` in PostgreSQL (or uses short TTLs <= 60s for authz-sensitive summaries) so Server B never serves stale unauthorized data.
