# 12 — Platform Evidence Capability Matrix & D-07 Evaluation

| Platform | Evidence Capability | Notes |
|---|---|---|
| **Codeforces** | `AUTOMATIC_EVALUATION_SUPPORTED` | Canonical ID `${contestId}${index}`, verdict `AC`/`OK`, submission timestamp |
| **AtCoder** | `AUTOMATIC_EVALUATION_SUPPORTED` | Canonical task ID (e.g. `abc300_a`), verdict `AC`, submission timestamp |
| **LeetCode** | `AUTOMATIC_EVALUATION_LIMITED` | Canonical slug from recent accepted submissions; older history requires manual fallback |
| **CodeChef** | `MANUAL_EVALUATION_REQUIRED` | No reliable complete per-problem accepted submission feed |
| **GeeksforGeeks** | `MANUAL_EVALUATION_REQUIRED` | No reliable complete per-problem accepted submission feed |
| **GitHub** | `MANUAL_EVALUATION_REQUIRED` | Contributions only; excluded from coding problem assignments |

- **No Aggregate-Count Cheating**: `evaluateAssignmentFromEvidence()` strictly requires verified `platform_accounts`, matching `canonical_problem_id`, accepted verdict, and valid `submitted_at` timestamp.
- **Deadline Semantics**: Submissions completed before `due_date` verify as `AUTO_VERIFIED` even if synchronized afterward; submissions after `due_date` are marked `OVERDUE`; missing timestamps become `MANUAL_REVIEW_REQUIRED`.
- **Auditable Manual Fallback**: `recordManualEvaluation()` validates `0 <= marks_awarded <= max_marks`, writes immutable rows to `assignment_evaluation_audit`, and prevents auto-reevaluation from overwriting manual decisions.
