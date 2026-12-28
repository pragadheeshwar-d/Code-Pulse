# 05 — Courses and Assignments Architecture

## 1. Schema Extension (Reusing `assignments`, `assignment_problems`, `batches`)
- **New Tables**: `departments`, `courses`, `course_modules`, `course_module_problems`, `course_assignments` (targeting departments/batches/students), `announcements`.
- **Extended Tables**: `assignments` (add `start_at`, `course_id`, `module_id`, `allow_late`, `evaluation_mode`), `assignment_submissions` / `assignment_evaluations` (persisting verified completion evidence).

## 2. Evidence-Based Automatic Evaluation

```mermaid
flowchart LR
  Sync["Existing Synced Submissions\n(user_problems + platform_accounts)"] --> Check{"Verified Account\n& Canonical Problem ID?"}
  Check -->|Yes| Status{"Accepted Status &\nTimestamp <= Deadline?"}
  Check -->|No / Platform Lacks Submission API| Manual["Explicit 'unverified' /\nManual Professor Review"]
  Status -->|On Time| Pass["COMPLETED (Verified)"]
  Status -->|After Deadline| Late["COMPLETED_LATE"]
```

## 3. Platform Automatic Evaluation Support Matrix

| Platform | Problem-Level Evidence | Auto-Evaluation Support |
|---|---|---|
| **Codeforces** | Official `user.status` API (`verdict === 'OK'`, `creationTimeSeconds`, `contestId + index`) | **Full Automatic** |
| **AtCoder** | `kenkoooo.com` submissions API (`result === 'AC'`, `epoch_second`, `problem_id`) | **Full Automatic** |
| **LeetCode** | `recentAcSubmissionList` (last 20 AC submissions + `timestamp`, `titleSlug`) | **Partial Automatic** (recent 20; manual review fallback for older solves) |
| **CodeChef** | HTML scrape (total solved + recent problems; limited timestamps) | **Best-Effort / Manual Review Fallback** |
| **GeeksforGeeks** | Next.js payload scrape (aggregate counts; no full per-problem timestamp list) | **Manual / Unverified Fallback** |
| **GitHub** | Repo/commit activity (not problem-based) | **Not Applicable** |

*Rule*: Assignment pages NEVER trigger external platform fetches; they evaluate strictly against persisted `user_problems` and `platform_accounts`.
