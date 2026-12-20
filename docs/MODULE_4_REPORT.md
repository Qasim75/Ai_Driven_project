# Module 4 report: Execution engine & online code judge

All results below come from runs in the development sandbox on 2026-12-20 (PostgreSQL 16, Redis 7, Node 22, Chrome). **Docker Hub and the public Judge0 endpoints are blocked there**, so Judge0 could not be pulled or started, and **no student or reference code was actually compiled or executed during this module**. Where a test needed Judge0, it used an HTTP test double that speaks Judge0's API but does not run code. Everything that depends on real execution is listed as unverified in section 9.

## 1. Delivery
`violet-nexus-module4.zip`: the repository with full git history; Module 4 is one commit on top of Module 3 (`c54c7e4`). GitHub isn't connected to this session, so nothing was pushed.

## 2. What was built
| Area | Result |
|---|---|
| Judge0 | Self-hosted Judge0 CE 1.13.1 in Docker Compose: `judge0-server`, `judge0-workers`, `judge0-db`, `judge0-redis`; no public port; DB/Redis on an `internal: true` network; API token; network/callbacks/compiler options disabled; CPU, wall, memory, process and file-size limits plus caps |
| Execution library | `packages/execution`: Judge0 client (batch create + poll, base64, auth header, transient vs permanent errors), engine with health checks, verified language map, verdict normalisation, output comparison (3 modes), scoring, queue contract |
| Worker | `apps/worker`: BullMQ consumer, idempotent claims, retries for transient failures only, final-failure handling, score recompute under a row lock, sweeper (queue timeout, stuck validations, run retention), graceful shutdown |
| API | Engine registered with `setExecutionEngine()` at startup; queue producer; Run (create/poll/cancel); Submit with idempotency key and all 10 checks; history; safe per-case results; attempts (start/resume/finish); activity; teacher results, submission views, validation history; admin execution status; `execution.enabled` kill switch; health |
| Reference validation | Real engine through the worker: PENDING → RUNNING → PASSED / FAILED; stays PENDING when the engine or a language is unavailable; history + per-case details; reset on reference/test-case/limits/comparison/language change; strict publish gate; `publishedWithPendingValidation` cleared only after a full pass; Library filter for pending-published problems |
| Scoring | Partial (weights), all-or-nothing, penalties, BEST/LAST, limits, server-side personal deadline, race-safe recompute (SCORING_DOCUMENTATION.md) |
| Workspace UI | Language selector, Monaco, starter code, per-browser drafts, Run, Submit, custom input with example buttons, output/errors/compile output, status, time, memory, cancel, per-case results (hidden = verdict only), score, history, attempt timer, limit/deadline notices; responsive |
| Teacher/admin UI | Validation status with live polling, per-case strip, history, re-run, pending-published warning; output comparison setting; test Results tab with submission drill-down; Judge0/worker/queue health on the admin dashboard; kill switch unlocked in settings |
| Student UI | Start/resume test with server-clock timer, score so far, finish test; problem scores in the list; real activity grid |

## 3. Setup commands
```bash
npm install
docker compose up -d postgres redis mailpit
cp apps/api/.env.example apps/api/.env && cp apps/worker/.env.example apps/worker/.env   # set DATABASE_URL, JUDGE0_*
npm run db:deploy && npm run db:seed
npm run build -w @vn/shared && npm run build -w @vn/execution
npm run dev:api & npm run dev:worker & npm run dev:web
```
Windows (PowerShell): same npm commands; `Copy-Item` instead of `cp`; Judge0 needs a Linux VM or WSL2 (JUDGE0_SETUP.md).

## 4. Docker
```bash
cp .env.example .env      # POSTGRES_PASSWORD, SEED_ADMIN_*, and JUDGE0_AUTH_TOKEN / JUDGE0_AUTHZ_TOKEN / JUDGE0_DB_PASSWORD / JUDGE0_REDIS_PASSWORD
docker compose up -d --build
docker compose exec api node dist/scripts/seed.js
```
The host needs cgroup v1 for Judge0 (JUDGE0_SETUP.md). `docker compose config` passes for `docker-compose.yml` and with the `docker-compose.judge0-dev.yml` override. **Not run:** image pulls and builds are blocked in the sandbox, so no container (including the new worker image and the updated API image) has been built or started.

## 5. Environment variables
New, all documented in `.env.example`, `apps/api/.env.example`, `apps/worker/.env.example`:
- Compose: `JUDGE0_AUTH_TOKEN`, `JUDGE0_AUTHZ_TOKEN`, `JUDGE0_DB_PASSWORD`, `JUDGE0_REDIS_PASSWORD` (required), `JUDGE0_WORKERS`, `WORKER_CONCURRENCY`.
- API: `JUDGE0_URL` (unset = no execution), `JUDGE0_AUTH_TOKEN`, `JUDGE0_AUTH_HEADER`, `EXECUTION_QUEUE_PREFIX`, `EXECUTION_QUEUE_MAX`, `RUN_RATE_PER_MIN`, `SUBMIT_RATE_PER_MIN`, `MAX_PENDING_PER_STUDENT`.
- Worker: `DATABASE_URL`, `REDIS_URL`, `JUDGE0_URL`, `JUDGE0_AUTH_TOKEN`, `JUDGE0_POLL_TIMEOUT_MS`, `WORKER_CONCURRENCY`, `EXECUTION_STUCK_AFTER_SEC`, `RUN_RETENTION_DAYS`, `LOG_LEVEL`, `JUDGE0_LANG_*`.
No secrets are committed.

## 6. Migrations
- `20261220100000_module4_execution`: adds `RUNNING` to `ReferenceValidationStatus`; enums `OutputComparison`, `SubmissionStatus`, `CaseVerdict`; `problems.outputComparison`, `reference_solutions.validationDetails`; tables `reference_validations`, `test_attempts`, `submissions`, `submission_results`, `test_problem_scores`, `code_runs`.
- `20261220110000_module4_execution_setting`: sets `execution.enabled` to `true` (it was a locked placeholder).
- Apply with `npm run db:deploy` (Docker: automatic on API start). No earlier migration was edited; nothing is dropped.
- In the sandbox both were applied with `psql` to the dev and test databases (Prisma's schema engine can't be downloaded there), `prisma validate` passes, and every API/worker test runs against the result.

## 7. Tests
| Suite | Result |
|---|---|
| `prisma validate` | ✅ valid |
| `npm run typecheck` (shared, execution, API, worker, web) | ✅ 0 errors |
| Execution library (Vitest) | ✅ 19 passed; 6 real-Judge0 tests **skipped** (no Judge0) |
| API (Vitest, real Postgres + Redis + BullMQ + worker, Judge0 test double) | ✅ 111 passed (84 from Modules 1–3, unchanged, + 27 new) |
| Worker (Vitest, real Postgres, Judge0 test double) | ✅ 7 passed |
| Web (Vitest + RTL) | ✅ 31 passed (23 existing + 8 new) |
| Builds (shared, execution, API, worker, web) | ✅ |
| Playwright, stack **without** engine (auth + Module 3) | ✅ 13 passed, 5 skipped (Module 4 spec and one desktop-only flow on mobile): same as the Module 3 baseline |
| Playwright, stack **with** API + worker + Judge0 test double (`module4.spec.ts`) | ✅ 3 passed, 1 skipped (desktop-only flow on mobile): validate → publish → join by code → start test → refresh keeps deadline → Run → wrong submit → accepted submit (45/50 after penalty) → history → test score → teacher results; 0 sentinel leaks in API responses and page HTML; mobile workspace without horizontal overflow |
| Real Judge0 tests (`npm run test:judge0`), real-engine E2E (`E2E_REAL_JUDGE0=1`) | ⚠️ **not run** |

New API tests cover: run output/CE/RE, cancel, ownership, input validation, pending cap, 413, kill switch; accepted/partial/CE/TLE/MLE/OLE/RE verdicts; hidden-data sentinels and exact hidden key set; no `expected_output` sent to Judge0; idempotency; engine unavailable (503, nothing recorded); Judge0 failing mid-grading (INTERNAL_ERROR after retries); attempts, refresh, deadline cap, deadline passed, finish; penalties, BEST, LAST, ALL_OR_NOTHING, limit (internal errors excluded); language rules; teacher ownership; validation PASSED/FAILED/PENDING, reset on change, strict gate, publish after pass.

## 8. Languages
| Language | Mapping (default id) | Pipeline (test double) | Real execution |
|---|---|---|---|
| Python | 71 | ✅ | ⚠️ not verified |
| C | 50 | ✅ | ⚠️ not verified |
| C++ | 54 | ✅ | ⚠️ not verified |
| Java | 62 | ✅ | ⚠️ not verified |
| JavaScript | 63 | ✅ | ⚠️ not verified |

The ids are Judge0 CE 1.13.1's published defaults and were **not** checked against an installed Judge0. The app checks them itself at startup (id exists and the installed name matches) and disables any language that fails.

## 9. Unverified items and known limitations
Unverified (need a machine with Docker Hub access and cgroup v1):
1. Pulling and running Judge0 1.13.1; its environment settings and network isolation in practice.
2. Real compilation/execution in all five languages, including the TLE/MLE/OLE/RE mapping on real Judge0 output (`judge0.real.test.ts`).
3. Real-engine E2E (`E2E_REAL_JUDGE0=1`).
4. Building and running the new worker image and the updated API image; `docker compose up` end to end.
5. The WSL2 cgroup workaround in JUDGE0_SETUP.md.

Known limitations:
- Memory-limit verdicts use a heuristic (memory ≥ 95 % of the limit or an out-of-memory message): Judge0 1.13 has no MLE status.
- Results are delivered by polling (≈1 s), not push.
- Rate limits use the in-memory store (per API instance).
- Workspace drafts are saved in the browser (localStorage), not on the server.
- No teacher rejudge or manual score override yet.
- Teacher submission lists show the latest 200.
- Java problems need ≥ 256 MB memory on Judge0.
- Run is still allowed in a test after the deadline (it never affects scores).

Bugs found and fixed in this module: cancelling a job in a paused queue, 500 instead of 413 for oversized bodies, duplicate validation requests could leave references RUNNING until the sweeper reset them (now ignored while one is running), and my worker tests deleting the **development** database's rows (Prisma loads `apps/api/.env`); destructive test helpers now refuse any database whose name doesn't end in `_test`. No open bugs are known; that doesn't make up for the unverified items above.

## 10. Files
Created:
- `packages/execution/` (src: types, errors, languages, compare, verdict, judge0, scoring, engine, queue, index; testing: fake-judge0, serve-fake-judge0; tests: compare, scoring, judge0-client, judge0.real)
- `apps/worker/` (src: config, logger, db, grading, processor, runner, index; tests/processor.test.ts; Dockerfile; package/tsconfig/vitest config; .env.example)
- `apps/api/prisma/migrations/20261220100000_module4_execution/`, `20261220110000_module4_execution_setting/`
- `apps/api/src/modules/execution/queue.ts`, `modules/problems/validation-dispatch.ts`, `modules/submissions/{access,serializers,student-execution.routes,teacher-results.routes}.ts`
- `apps/api/tests/{exec-harness,execution.test}.ts`
- `apps/web/src/components/execution/bits.tsx`, `hooks/{usePolling,useServerClock}.ts`, `pages/teacher/tests/TestResultsTab.tsx`, `test/{workspace,reference-validation}.test.tsx`
- `docker-compose.judge0-dev.yml`, `tests/e2e/module4.spec.ts`
- `docs/{EXECUTION_ENGINE_DOCUMENTATION,JUDGE0_SETUP,SCORING_DOCUMENTATION,MODULE_4_REPORT}.md`

Modified:
- Root: `package.json` (scripts), `package-lock.json`, `docker-compose.yml`, `.env.example`, `.gitignore`, `README.md`
- API: `package.json`, `Dockerfile`, `tsconfig.json`, `.env.example`, `prisma/schema.prisma`, `src/{app,server}.ts`, `config/env.ts`, `middleware/error.ts`, `modules/execution/execution.adapter.ts`, `modules/problems/{problems.routes,problems.service,problem.serializers,readiness.service}.ts`, `modules/{student,teacher}/*.routes.ts`, `modules/health/health.routes.ts`, `modules/admin-settings/admin.routes.ts`, `modules/submissions/README.md`, `queues/README.md`, `scripts/seed.ts`, `tests/{helpers,setup-env}.ts`
- Shared: `packages/shared/src/problems.ts`
- Web: `lib/types.ts`, `pages/student/{WorkspacePage,StudentTestPage,StudentProblemPage,StudentDashboard}.tsx`, `pages/teacher/problems/{CodePanels,ProblemEditorPage}.tsx`, `pages/teacher/tests/TestBuilderPage.tsx`, `pages/teacher/TeacherDashboard.tsx`, `pages/admin/{AdminDashboard,AdminSettingsPage}.tsx`
- E2E: `tests/e2e/module3.spec.ts` (new pending text; skipped on a stack with an engine)
- Docs: API_DOCUMENTATION, ARCHITECTURE, DATABASE_SCHEMA, SECURITY_IMPLEMENTATION, MODULE_ROADMAP, AI_USAGE_LOG, PROBLEM_MANAGEMENT, STUDENT_ACCESS_DOCUMENTATION, TEST_BUILDER_DOCUMENTATION, MODULE_1/2/3_REPORT (Docker correction)

No existing test or document was removed.

## 11. Completion estimate
About **90 %** of the Module 4 scope is implemented. About **70 %** is verified by actually running it. The gap is the most important property of the module: real code compiling and running correctly in Judge0 for all five languages, plus the Docker run. The pipeline around it (queue, worker, retries, idempotency, scoring, security, UI) is tested end to end, but only against a test double.

## 12. How to test the workflow
1. Start the stack (section 4) on a cgroup-v1 Linux host. Admin → Dashboard: judge0 **up**, "5/5 languages verified", worker **up**.
2. Run the real tests: `docker compose -f docker-compose.yml -f docker-compose.judge0-dev.yml up -d judge0-server judge0-workers`, then `JUDGE0_URL=http://127.0.0.1:2358 JUDGE0_AUTH_TOKEN=… npm run test:judge0`.
3. Teacher: create a problem (≥ 2 public, ≥ 8 hidden cases), add a reference solution, **Reference → Run validation** → "Passed all test cases"; break the reference → "Failed validation"; Publish (only possible after a pass).
4. Teacher: create a test with this problem, a 10 % penalty and a submission limit; assign a student; publish.
5. Student: open the test → **Start test** (timer); refresh (same deadline); open the problem → workspace. **Run** with custom input; submit a wrong solution, then a correct one in each language. Check verdicts, the "Hidden #n" rows (verdict only), score with penalty, history, and the score on the test page.
6. Try CE, runtime error, infinite loop (TLE), large allocation (MLE) and huge output (OLE).
7. Teacher: test → **Results** → open a submission.
8. Stop `judge0-server`: Run/Submit show "Code execution is unavailable"; a submission queued during the outage ends as "Judge error / doesn't count"; validation stays pending.
9. Real-engine E2E: API and worker with `JUDGE0_URL`, then `E2E_EXECUTION=1 E2E_REAL_JUDGE0=1 npx playwright test tests/e2e/module4.spec.ts`.
