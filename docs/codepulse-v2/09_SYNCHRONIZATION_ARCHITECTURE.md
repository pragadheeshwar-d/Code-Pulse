# 09 — Synchronization Architecture

## 1. Controlled Synchronization Rules
- **Manual-Only Default**: `ENABLE_AUTO_SYNC=false` (no periodic background cron waking Neon).
- **Proposed Configurable Defaults**: `SYNC_COOLDOWN_HOURS=6`, `MAX_USER_SYNCS_PER_DAY=4`, `MAX_CONCURRENT_JOBS=3`, `MAX_CONCURRENT_PLATFORMS=2`, `MAX_PENDING_JOBS=50`.
- **Connected-Platform-Aware**: Replace incomplete hardcoded `SYNC_JOB_PLATFORMS = ['leetcode', 'geeksforgeeks', 'atcoder']` (`syncJob.service.ts:36`) with dynamic lookup of the user's **verified, connected** accounts across all 5 problem platforms (`leetcode`, `codechef`, `codeforces`, `geeksforgeeks`, `atcoder`) plus GitHub (`platform_accounts` / GitHub config).
- **Professor Bulk Sync**: Disabled by default.

## 2. Synchronization Lifecycle

```mermaid
flowchart TD
  Req["Manual Sync Request (POST /api/sync)"] --> Auth["Auth & Cooldown/Daily Quota Check"]
  Auth -->|429 if cooldown/quota exceeded| Reject["Return next_eligible_sync_at"]
  Auth -->|Eligible| Dedup["Advisory Lock + Active Job Dedup (sync_jobs)"]
  Dedup --> Claim["Active Server Claims Job (claim_token, generation, lease)"]
  Claim --> Fetch["Bounded Fetch of Verified Connected Platforms"]
  Fetch --> Norm["Normalize & Compare Against Latest Snapshot"]
  Norm --> Persist["Atomic PG Transaction: Snapshots + Submissions + Activity"]
  Persist --> Eval["Update Assignment Evaluations + Leaderboard + Invalidate L2 Cache"]
  Eval --> Done["Mark completed / partially_completed (preserve prior data on failure)"]
```

## 3. Shutdown & Stale-Worker Safety (`F-002`)
- Track all active `processSyncJob` promises in `SyncJobService`.
- On `SIGINT`/`SIGTERM` or planned alternation drain: stop claiming new jobs, await active job drain (with bounded timeout), then close `pg.Pool`—eliminating `Cannot use a pool after calling end on the pool`.
