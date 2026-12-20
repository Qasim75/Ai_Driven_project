# Module 3 completion report

All results below come from runs in the development sandbox on 2026-12-20 (PostgreSQL 16, Redis 7, Node 22, Chrome; a local SMTP server stood in for Mailpit).

## 1. Summary
Teachers can author problems in a step-based, tabbed studio (Markdown statement with preview, I/O, constraints, scoring, limits); manage public and hidden test cases including CSV/JSON/ZIP bulk import with row-level validation; provide starter code and reference solutions; run them through a publication checklist; share problems through a question bank; and build timed tests with problems, marks, rules, access codes, optional passwords and student assignments. Students see their tests, join them (assignment or code), and read authorized problems with public examples and starter code. Hidden test data, reference solutions and teacher notes never reach students.

**Not implemented (by design):** code execution. Reference validation is wired through an adapter and stays **pending**; nothing reports a pass.

## 2. Folder structure (new or changed in Module 3)
```
apps/api/prisma/migrations/20261220000000_module3_problems_tests/
apps/api/src/modules/execution/execution.adapter.ts        engine interface (Module 4 implements)
apps/api/src/modules/problems/{problem.access,problem.serializers,problems.service,problems.routes,readiness.service}.ts
apps/api/src/modules/test-cases/{import.service,test-cases.routes}.ts
apps/api/src/modules/tests/{tests.service,tests.routes}.ts
apps/api/src/modules/teacher/teacher.routes.ts              overview + authoring router + student picker
apps/api/src/modules/student/student.routes.ts              tests, joining, problems
apps/api/tests/{m3-fixtures,problems,test-cases,tests-builder,student-access}.test.ts
packages/shared/src/problems.ts                             languages, zod schemas, limits, readiness types
apps/web/src/components/{code,markdown,problems}/           Monaco (local), safe Markdown + editor, shared problem UI
apps/web/src/components/ui/{toast,skeleton,confirm,tabs}.tsx
apps/web/src/pages/teacher/problems/{ProblemLibraryPage,QuestionBankPage,ProblemEditorPage,TestCaseManager,CodePanels}.tsx
apps/web/src/pages/teacher/tests/{TestListPage,TestBuilderPage}.tsx
apps/web/src/pages/student/{StudentTestPage,StudentProblemsPage,StudentProblemPage,WorkspacePage}.tsx
apps/web/src/test/{markdown,problem-studio,student-tests}.test.tsx
tests/e2e/{helpers.ts,module3.spec.ts}
docs/{PROBLEM_MANAGEMENT,TEST_CASE_MANAGEMENT,TEST_BUILDER_DOCUMENTATION,STUDENT_ACCESS_DOCUMENTATION,MODULE_3_REPORT}.md (+ updates)
```

## 3. Database
One additive migration: `problems`, `test_cases`, `problem_starter_codes`, `reference_solutions`, `tests`, `test_problems`, `test_assignments` + 11 enums. Unique: problem slug, (problem, language) for starter/reference, access code, (test, problem), (test, student). RESTRICT on every user link, on problem↔test-problem and on test↔assignment. No Module 1/2 table altered except new relations. Applied to dev and test databases. Details: DATABASE_SCHEMA.md.

## 4. API endpoints
21 problem/test-case/starter/reference endpoints, 13 test/assignment endpoints, 1 student picker, 6 student endpoints. Full list: API_DOCUMENTATION.md. The spec's endpoint names are used, plus a few additions (stats, tags, readiness, revert-to-draft, reorder, templates, duplicate case, access-code regeneration, join-by-code, remove assignment).

## 5–11. Feature status
| Area | Status |
|---|---|
| Problem creation & editing | Done: step-based create, 9-tab workspace, Markdown + preview (tables, code, math), all fields, server validation, slugs |
| Problem library | Done: search, difficulty/status/tag filters, sort by created/updated/title, pagination, view/edit/duplicate/archive/delete |
| Public & hidden test cases | Done: add/edit/delete/duplicate/toggle/reorder/weights/categories, minimum counters, bulk import CSV/JSON/ZIP with templates, preview, row errors, all-or-nothing commit |
| Reference solutions | Done: per-language Monaco editor, stored privately, validation adapter; **validation pending, never faked** |
| Starter code | Done: per enabled language with signature and instructions; loaded by the student workspace |
| Publication workflow | Done: DRAFT/PUBLISHED/ARCHIVED, content lock, readiness checklist, explicit acknowledgement while no engine exists, strict gate once an engine is registered (tested with a test double) |
| Question bank | Done: browse/search/filter, read-only view, duplicate, reuse in tests, ownership rules |
| Test builder | Done: all listed fields, create/edit/duplicate/publish/archive, problems with order and marks, time-window validation, server time |
| Student assignments | Done: individual and multi-select assignment, code joining, optional hashed password, removal before start, assigned/joined status. **Groups not supported** (no group model) |
| Student interface | Done: assigned/available tests, join by code, test page with server-time countdown, library, problem details with public examples and starter code, workspace integration |

## 12. Hidden-test security results
- API (`student-access.test.ts`): sentinel strings in hidden inputs/outputs, reference code and teacher notes; **all student endpoints** (7 URLs including manipulated queries) checked: **0 leaks**. Exact key sets asserted. Unauthorized/unpublished/not-yet-open/not-joined → 404.
- Bank view for other teachers: no hidden data, references or notes (asserted).
- E2E: every API response received by the student browser, the page HTML and direct calls to teacher endpoints (403) checked for 4 sentinels: **0 leaks**.
- Production JS bundle and API log grep for sentinels: **0 matches**.

## 13–14. Test, type and build results
| Check | Result |
|---|---|
| `npm run typecheck` (shared, api, web) | **pass** |
| `npm test`: API (Vitest + Supertest, real PostgreSQL/Redis) | **84 / 84** (45 from Modules 1–2 + 39 new: problems 13, test cases 8, test builder 7, student access 11) |
| `npm test`: web (Vitest + RTL) | **23 / 23** (14 + 9 new: Markdown XSS 3, problem studio 3, student pages 3) |
| `npm run build` (shared, api, web) | **pass**; main bundle 147 kB gzip; Monaco and KaTeX in lazy chunks |
| Playwright (real API + DB + SMTP, desktop + Pixel 7) | **13 passed, 1 skipped by design** (Module 2 flows ×2 devices, Module 3 authoring flow on desktop, student layout on both) |
| Width audit (teacher 15 routes + student 5 routes, desktop + mobile) | no horizontal overflow after the fix; no console errors |

## 15. Docker
Compose file unchanged in structure and validated (`docker compose config`). The API image builds the engine-free Prisma client; the web image bundles Monaco. **`docker compose up` was not run**: the sandbox has no Docker daemon.

## 16. Known bugs and limitations
- Student groups are not supported (multi-select and code joining instead).
- Reference validation is pending until Module 4; problems published meanwhile are flagged `publishedWithPendingValidation`.
- Scoring rules, penalties, submission limits and the per-student duration timer are stored but only enforced once submissions exist (Module 4).
- Rate limits are per API instance (in-memory).
- The authoring flow is usable on mobile but optimized for desktop; the long e2e authoring flow runs on desktop only.
- Monaco chunk is about 600 kB gzip (loaded only on code-editing pages).

## 17. Missing requirements
- "Assign tests to selected student groups where supported": not supported (no groups).
- "Successful reference solution validation through the actual execution engine": intentionally pending until Module 4, as the spec requires.
- Docker run not executed here.

## 18. Verified completion
About **93 %** of the Module 3 scope is implemented and verified by running it. Unverified or missing: the Docker run, student groups, and engine validation (which belongs to Module 4).

## 19. Setup and run
```bash
npm install
docker compose up -d postgres redis mailpit
cp apps/api/.env.example apps/api/.env            # set DATABASE_URL, SEED_ADMIN_*
npm run db:deploy                                  # applies all three migrations
npm run db:seed
npm run dev:api & npm run dev:web                  # http://localhost:5173
npm run typecheck && npm test && npm run build
# E2E (needs Mailpit + seeded admin):
AUTH_RATE_LIMIT_MAX=1000 npm run dev:api & npm run dev:web & npx playwright install chromium && npm run test:e2e
# Full stack in Docker:
cp .env.example .env && docker compose up --build
```

## 20. Starting Module 4
1. Add Judge0 + a worker (`apps/worker`) to compose; add `bullmq` and an `execution` queue on the existing Redis connection.
2. Implement `ExecutionEngine` (`apps/api/src/modules/execution/execution.adapter.ts`) and call `setExecutionEngine()` at startup. That alone switches publishing to the strict gate and makes "Run validation" produce real PASSED/FAILED results.
3. Re-validate problems with `publishedWithPendingValidation = true` and clear the flag on pass.
4. Add `TestAttempt` (start time, per-student deadline from `durationMinutes`, capped by `endsAt`), `Submission` and `SubmissionResult` tables referencing `test_assignments`, `problems` and `users` with RESTRICT.
5. Scoring service: weights (partial) / all-or-nothing, best or last submission, wrong-attempt penalty, `maxSubmissionsPerProblem`.
6. Enable Run/Submit in `WorkspacePage` (it already loads starter code via `?problem=`); hidden-case results must be reported to students as pass/fail counts only, never inputs or outputs.

> **Correction (Module 4):** this report says the sandbox had no Docker daemon. A daemon could in fact be started; the real blocker was that Docker Hub is unreachable from the sandbox, so no images could be pulled. The Docker run remains unverified. See AI_USAGE_LOG.md, entry 4.
