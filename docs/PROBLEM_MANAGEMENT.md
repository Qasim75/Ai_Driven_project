# Problem management (Module 3)

Teacher UI: **Studio → Problems** (`/teacher/problems`), **Question bank** (`/teacher/bank`), editor at `/teacher/problems/:id`.
API: `/api/v1/teacher/problems/*` (roles TEACHER and ADMIN; per-record ownership checks).

## Creating a problem (step-based)
1. **Name it** (`/teacher/problems/new`): title, difficulty, category, tags → creates a private **draft** with sensible defaults (100 marks, partial scoring, 2 s, 256 MB, 64 KB output, all five languages enabled). The slug is generated from the title and made unique (`two-sum`, `two-sum-2`, …).
2. **Workspace tabs**, each saved independently:

| Tab | Contents |
|---|---|
| Details | Title, slug, difficulty, category, tags, enabled languages, question-bank sharing, practice access, private teacher notes |
| Statement | Markdown editor (toolbar, write / split / preview) for the statement and an optional explanation |
| I/O & constraints | Input format, output format, constraints (Markdown, math supported) |
| Scoring & limits | Total marks, partial (weighted) or all-or-nothing, time / memory / output limits, stop-at-first-failure or run-all |
| Test cases | Public/hidden test case manager, bulk import (see TEST_CASE_MANAGEMENT.md) |
| Starter code | Per enabled language: code (Monaco), optional function signature, optional instructions |
| Reference | Reference solution per language (Monaco), validation status, "Run validation" |
| Student preview | The exact student view: statement + public examples only |
| Publish | Readiness checklist and lifecycle actions |

All fields are validated server-side with the shared zod schemas (`packages/shared/src/problems.ts`); update schemas are `.strict()` so unknown fields (e.g. `authorId`, `status`) are rejected.

## Markdown
Rendered with `react-markdown` + GFM (tables, task lists, fenced code) + KaTeX for `$inline$` and `$$block$$` math. Raw HTML in the source is **not** rendered (shown as text), and `javascript:` / unsafe URLs are stripped. Links open in a new tab with `rel="noopener noreferrer nofollow"`. Covered by `apps/web/src/test/markdown.test.tsx`.

## Lifecycle
```
DRAFT ──publish──▶ PUBLISHED ──archive──▶ ARCHIVED
  ▲                    │                     │
  └──revert-to-draft───┴─────────────────────┘   (only if no published/archived test uses it)
```
| State | Who sees it | Editable |
|---|---|---|
| DRAFT | Author, admins | Everything |
| PUBLISHED | + question bank (if shared), + students via joined tests or practice | Only sharing, practice, tags, category, teacher notes |
| ARCHIVED | Author, admins; students only through tests they already joined | Same as published; can't be added to new tests |

Content of published/archived problems is locked (`409 PROBLEM_LOCKED`) so test results always refer to the version students saw. To change it: revert to draft (if no non-draft test uses it) or duplicate.

## Readiness checklist (publication requirements)
| Check | Rule |
|---|---|
| Valid title | ≥ 3 characters |
| Complete statement | ≥ 30 characters |
| Input and output formats | both non-empty |
| Constraints | non-empty |
| Public test cases | ≥ 2 |
| Hidden test cases | ≥ 8 |
| Valid scoring | marks ≥ 1, at least one case, every weight ≥ 1 |
| Starter code | non-empty starter for **every enabled language** |
| Reference solution | at least one, in an enabled language |
| Reference passes every test case | needs the execution engine (see below) |

`GET /teacher/problems/:id` returns `readiness` with each check's state (`pass` / `fail` / `pending`). Publishing with any `fail` returns `400 NOT_READY` with the failing checks.

## Reference validation
> **Module 4 update:** the real Judge0 engine is registered at API startup when `JUDGE0_URL` is set, and validation runs in the worker (statuses PENDING → RUNNING → PASSED/FAILED, history, per-case details). See EXECUTION_ENGINE_DOCUMENTATION.md → Reference validation. The text below describes the behaviour when no engine is available, which is unchanged except for the wording "Not run: the execution engine is not available. This is not a pass."

The final requirement, "the reference solution passes every test case", needs real code execution. Without an engine the platform therefore:
- defines the adapter `apps/api/src/modules/execution/execution.adapter.ts` (`ExecutionEngine.runReference()`); the default implementation reports `isAvailable() = false` and refuses to run;
- keeps every reference solution at `validationStatus = PENDING` until a real engine reports a result; "Run validation" returns **202** with "Validation is pending… No result was produced.";
- resets validation to PENDING whenever test cases or reference code change;
- shows the check as **Pending: "Not run: the execution engine arrives in Module 4. This is not a pass."**

Publishing policy:
- **No engine (Module 3):** if every other check passes, the teacher may publish only by explicitly confirming (`acknowledgePendingValidation: true`, a checkbox in the UI). Without it the API returns `409 VALIDATION_PENDING_ACK`. The problem is stored with `publishedWithPendingValidation = true` and labelled "reference validation pending" everywhere teachers see it.
- **Engine attached (Module 4):** the acknowledgement no longer helps; publishing requires every reference solution to be `PASSED` (`400 VALIDATION_REQUIRED` otherwise). In Module 4 this is the production path whenever Judge0 is configured and healthy.

No code path in the application sets `PASSED` except a result returned by a registered engine.

## Duplicate, archive, delete
- **Duplicate** (`POST /:id/duplicate`): new draft owned by the caller, `sourceProblemId` set, copies statement, settings, all test cases, starter code and reference solutions (validation reset to PENDING). Another teacher's private notes are not copied.
- **Archive**: removes it from the bank, practice and new tests; existing tests keep it.
- **Delete** (`DELETE /:id`): only drafts or archived problems **not referenced by any test**; published → `409 PROBLEM_PUBLISHED`, referenced → `409 PROBLEM_IN_USE`. Deletion cascades only to the problem's own test cases, starter code and reference solutions. `test_problems.problemId` is `RESTRICT`, so the database itself refuses to remove a problem a test uses.

## Question bank and ownership
- Bank = problems with `isShared = true` and `status = PUBLISHED`, from every teacher (`GET /teacher/problems?scope=bank`).
- Other teachers get a **read-only bank view**: statement, I/O, constraints, public examples, starter code, case counts. Not hidden cases, reference solutions or teacher notes. They can **duplicate** it (the copy includes hidden cases so the problem works) and **use it in their tests as-is**.
- Editing another teacher's problem: `403` if it's in the bank, `404` if it isn't (private drafts don't reveal existence). Admins can manage any problem.

## Overview (studio home)
`GET /teacher/problems/stats`: my problems, published, drafts, archived, problems in the question bank, six most recently updated problems.
