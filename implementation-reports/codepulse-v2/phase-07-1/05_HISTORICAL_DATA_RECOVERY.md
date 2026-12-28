# Phase 7.1 — Historical Data Recovery Assessment

- **Available Authoritative Sources**:
  - `user_problems` (`solved_at`) and `submission_evidence` (`submitted_at`) contain timestamped solve records.
  - `stat_snapshots` contains only aggregate counts (`total_solved`, `active_days`, `contest_count`, `rating`) and cannot be used to reconstruct specific historical dates or individual contest records without inventing data.
- **Policy**:
  - No synthetic activity dates or contest records were invented.
  - Users who synced prior to the `sync.service.ts` PostgreSQL fix will populate `activity_records`, `contests`, and `contest_results` on their next authorized manual sync (`student:${userId}` and `public_profile:${userId}` cache versions are bumped even when snapshot `content_hash` is unchanged).
