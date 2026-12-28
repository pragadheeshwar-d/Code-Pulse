# Phase 7.1 — Assignment Evaluation Integrity

- **Evidence-Based Evaluation (`backend/src/services/evaluation.service.ts`, `phase6.routes.ts`, `sync.service.ts`)**:
  - `sync.service.ts` persists verified accepted submissions into `submission_evidence` inside `withAuthoritativeTransaction` (`ON CONFLICT DO NOTHING` deduplication).
  - `evaluateAssignmentFromEvidence` evaluates against canonical problem IDs, assignment eligibility, deadlines, and verified platform ownership without triggering external synchronization or inferring completion from aggregate solved counts.
  - Manual evaluations (`recordManualEvaluation`) are preserved across automatic re-evaluation and logged to `assignment_evaluation_audit`.
- **Verified in**: `backend/tests/phase6_professor_courses_eval.test.ts` (included in full backend regression).
