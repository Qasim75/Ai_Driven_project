# Execution engine (Module 4)

Students' code runs **only inside Judge0 CE's isolate sandbox**. The API and the worker never execute submitted code: no `child_process`, no `eval`, no shell. They send code to Judge0 over HTTP and store the normalised results.

## Pipeline
```
Workspace (React)
  │ POST /student/runs | /student/submissions   (session cookie + CSRF header + Idempotency-Key)
  ▼
API (Express) ── auth → RBAC → Zod validation → access checks (problem / test / attempt / deadline / language / limit)
  │ 1. INSERT code_runs | submissions (status QUEUED)          ← PostgreSQL
  │ 2. queue.add(job, { jobId: "submission:<id>" })              ← BullMQ on Redis (queue "execution")
  ▼ 202 Accepted { id, status: QUEUED }
Worker (apps/worker, BullMQ consumer)
  │ 3. claim: UPDATE … SET status=RUNNING WHERE status IN (QUEUED, RUNNING)   (terminal rows are never re-run)
  │ 4. POST /submissions/batch?base64_encoded=true  → poll GET /submissions/batch   ← Judge0 (internal network)
  │ 5. normalise verdicts, compare outputs in our code, score
  │ 6. one transaction: results + submission + (test) problem score recompute       ← PostgreSQL
  ▼
Workspace polls GET /student/runs/:id | /student/submissions/:id until the status is terminal.
```

## Components
| Piece | Location | Role |
|---|---|---|
| `@vn/execution` | `packages/execution` | Judge0 client, language map + verification, verdict normalisation, output comparison, scoring, queue contract. Pure library, unit-tested. |
| `Judge0ExecutionEngine` | `packages/execution/src/engine.ts` | Implements Module 3's `ExecutionEngine` interface (`isAvailable`, `runReference`) plus `runOnce` / `runCases`. Health check = Judge0 reachable **and** every language id verified. |
| API registration | `apps/api/src/server.ts` | When `JUDGE0_URL` is set: builds the engine, runs a health check, starts periodic checks (30 s) and calls `setExecutionEngine()`. Without it, the Module 3 "unavailable" engine stays and Run/Submit return 503. |
| Producer | `apps/api/src/modules/execution/queue.ts` | Lazy BullMQ `Queue`, deterministic job ids, `removeIfWaiting` for cancellation. |
| Validation dispatcher | `apps/api/src/modules/problems/validation-dispatch.ts` | Inline (tests / no worker) or queued (production, installed by `server.ts`). |
| Worker | `apps/worker` | `runner.ts` (BullMQ consumer), `processor.ts` (run / submission / validation), `grading.ts` (score recompute), periodic sweeper. |

## Jobs, idempotency and retries
- Job ids: `run:<id>`, `submission:<id>`, `validate:<problemId>`. BullMQ refuses a second job with the same id, so a record can't be queued twice.
- Clients send an `Idempotency-Key` header with each submission; `(studentId, clientKey)` is unique in the database, so a double click or a retried request returns the existing submission (`200 { duplicate: true }`).
- Claiming is a conditional `UPDATE`: a job for a record that is already terminal does nothing. A record left `RUNNING` by a crashed worker is picked up again (BullMQ re-delivers stalled jobs).
- The final write checks the record is still `RUNNING` inside the transaction, so a duplicate delivery that finishes second writes nothing.
- Retries: **only transient failures** (network errors, timeouts, Judge0 5xx/429, Redis/Judge0 unavailable) are retried: 3 attempts, exponential backoff from 2 s. Permanent failures (4xx from Judge0, unsupported language) throw `UnrecoverableError`: no retry.
- When a job will not be retried, `handleFinalFailure` writes an honest state: runs/submissions → `INTERNAL_ERROR` with "doesn't count; please try again"; validations → `PENDING` (never `PASSED`).
- Internal errors and cancellations **don't count** towards submission limits or scores.

## Queue timeout, crash safety, retention
The worker's sweeper runs every 60 s:
- runs/submissions still `QUEUED`/`RUNNING` after `EXECUTION_STUCK_AFTER_SEC` (default 600) → `INTERNAL_ERROR` ("Timed out in the execution queue").
- reference solutions stuck `RUNNING` → `PENDING`.
- custom runs older than `RUN_RETENTION_DAYS` (default 7) are deleted (they hold stdin/stdout only for the student's convenience).

Worker shutdown (`SIGTERM`) closes the BullMQ worker, which waits for active jobs; anything unfinished is re-delivered and re-claimed.

## Backpressure and limits (API)
| Check | Default | Error |
|---|---|---|
| Admin kill switch `execution.enabled` | on | 503 `EXECUTION_DISABLED` |
| Engine available + language verified | — | 503 `EXECUTION_UNAVAILABLE` (nothing recorded) |
| Pending runs / submissions per student | 3 (`MAX_PENDING_PER_STUDENT`) | 429 `TOO_MANY_PENDING` |
| Waiting jobs in the queue | 1000 (`EXECUTION_QUEUE_MAX`) | 503 `QUEUE_FULL` |
| Requests per student per minute | runs 30, submissions 10 | 429 `RATE_LIMITED` |
| Body size (runs/submissions) | 512 KB; source ≤ 100 000 chars; stdin ≤ 64 KB | 413 / 400 |
| Redis down when enqueueing | — | record marked `INTERNAL_ERROR`, 503 `QUEUE_UNAVAILABLE` |

Worker concurrency: `WORKER_CONCURRENCY` (default 4). Judge0's own parallelism: `JUDGE0_WORKERS` (`COUNT`, default 2).

## Run code vs Submit
| | Run | Submit |
|---|---|---|
| Input | the student's custom stdin | every test case (public + hidden) |
| Stored in | `code_runs` (purged after 7 days) | `submissions` + `submission_results` |
| Counts as an attempt / uses the limit / changes score | never | yes (except CE for penalties; internal errors never count) |
| Hidden data involved | never | yes, but never returned |
| Allowed after the deadline | yes (in a test, a run still needs access to the problem) | no |
| Cancel | while `QUEUED` (`DELETE /student/runs/:id`) | no |

## Limits sent to Judge0 (per submission)
`cpu_time_limit = timeLimitMs / 1000`; `wall_time_limit = min(cpu × 3 + 1, 30)` s (catches sleeping/blocked programs); `memory_limit = memoryLimitMb × 1024` KB; `max_file_size = max(maxOutputKb, 64)` KB; `max_processes_and_or_threads = 60`; `enable_network = false`; `number_of_runs = 1`. Judge0's `MAX_*` settings in `docker-compose.yml` cap what any request may ask for. Runs without a problem use 2000 ms / 256 MB / 64 KB.

## Verdict normalisation (`verdict.ts`)
We never send `expected_output` to Judge0; Judge0 "Accepted" (3) only means "ran and exited 0", and correctness is decided by `compare.ts`.

| Judge0 status | Our verdict |
|---|---|
| 3 Accepted (or 4) | OK → then compared: PASSED / WRONG_ANSWER; output > `maxOutputKb` → OUTPUT_LIMIT_EXCEEDED |
| 5 Time Limit Exceeded | TIME_LIMIT_EXCEEDED (TLE) |
| 6 Compilation Error | COMPILATION_ERROR (reported once for the whole submission) |
| 8 Runtime Error (SIGXFSZ) | OUTPUT_LIMIT_EXCEEDED (OLE) |
| 7, 9–12 Runtime Error | MEMORY_LIMIT_EXCEEDED if memory ≥ 95 % of the limit or stderr shows an out-of-memory error, otherwise RUNTIME_ERROR |
| 14 Exec Format Error | RUNTIME_ERROR |
| 13 Internal Error / unknown | INTERNAL_ERROR |

Judge0 1.13 has no dedicated memory-limit status, hence the heuristic; it is documented as such and covered by unit tests. stdout/stderr/compile output are clipped to 64 KB.

Overall submission status: `COMPILATION_ERROR` if compilation failed; `ACCEPTED` if every case passed; otherwise the most significant failure in this order: INTERNAL_ERROR, RUNTIME_ERROR, MEMORY_LIMIT_EXCEEDED, TIME_LIMIT_EXCEEDED, OUTPUT_LIMIT_EXCEEDED, WRONG_ANSWER. With "Stop at first failure" the remaining cases are `SKIPPED`.

## Output comparison (`compare.ts`, per problem)
Line endings (CRLF, CR) are always normalised to LF.
| Mode | Rule | Example |
|---|---|---|
| `TRAILING_WHITESPACE` (default) | ignore spaces/tabs at line ends and trailing blank lines | `"3  \n\n"` = `"3"`; `"1 2"` ≠ `"1  2"` |
| `EXACT` | byte-identical after newline normalisation | `"3\n"` ≠ `"3"` |
| `TOKENS` | same whitespace-separated tokens in order | `"1\n2"` = `"1 2"` |

Nothing trims inside lines or ignores case. Empty expected output is supported (`""` matches `""` and, in the default mode, `"\n"`). Covered by `packages/execution/tests/compare.test.ts`.

## Languages
| Enum | Judge0 id (default) | Expected installed name | Runtime (Judge0 CE 1.13.1) | Ext |
|---|---|---|---|---|
| PYTHON | 71 | `Python (3.…` | Python 3.8.1 | py |
| C | 50 | `C (GCC …` | GCC 9.2.0 | c |
| CPP | 54 | `C++ (GCC …` | GCC 9.2.0 | cpp |
| JAVA | 62 | `Java (OpenJDK …` | OpenJDK 13.0.1, class must be `Main` | java |
| JAVASCRIPT | 63 | `JavaScript (Node.js …` | Node.js 12.14.0 | js |

**Verification:** the defaults come from Judge0 CE 1.13.1's published language list. They have **not** been checked against a running Judge0 in the development sandbox (Docker Hub was unreachable; see MODULE_4_REPORT.md). That is why they are never trusted blindly: at startup and every 30 s the engine calls `GET /languages` and checks that each id exists **and** that its name matches the expected pattern. A language that fails is unusable (Run/Submit → 503, validation stays pending) and the admin dashboard shows the problem. Override an id with `JUDGE0_LANG_<ENUM>=<id>` after checking `GET /languages` on your instance.

## Logging
Structured pino logs with ids, verdicts, counts and timings only. Never logged: source code, stdin/stdout, hidden test data, reference solutions, Judge0 tokens or raw responses.

## Configuration
API: `JUDGE0_URL`, `JUDGE0_AUTH_TOKEN`, `JUDGE0_AUTH_HEADER`, `EXECUTION_QUEUE_PREFIX`, `EXECUTION_QUEUE_MAX`, `RUN_RATE_PER_MIN`, `SUBMIT_RATE_PER_MIN`, `MAX_PENDING_PER_STUDENT`.
Worker: `DATABASE_URL`, `REDIS_URL`, `EXECUTION_QUEUE_PREFIX`, `JUDGE0_URL`, `JUDGE0_AUTH_TOKEN`, `JUDGE0_AUTH_HEADER`, `JUDGE0_POLL_TIMEOUT_MS`, `WORKER_CONCURRENCY`, `EXECUTION_STUCK_AFTER_SEC`, `RUN_RETENTION_DAYS`, `LOG_LEVEL`, `JUDGE0_LANG_*`.
See `.env.example`, `apps/api/.env.example`, `apps/worker/.env.example`.

## Reference validation
`POST /teacher/problems/:id/reference-solutions/validate`:
- engine unavailable → 202, status stays/returns to `PENDING` with "Not validated: the execution engine is not available."
- engine available → references in enabled languages are set `RUNNING`, a `validate` job is queued (202); the worker runs each reference against every test case.
  - all pass → `PASSED`; any CE/RE/TLE/MLE/OLE/wrong output → `FAILED`; a language Judge0 can't run → `PENDING`.
  - writes only if the reference is still `RUNNING` and unchanged (`updatedAt` guard), so an edit during validation is never overwritten with a stale result.
  - each run adds a row to `reference_validations` (history) and stores per-case verdicts in `validationDetails` (teacher-only).
  - `publishedWithPendingValidation` is cleared only when every reference passes.
- Editing a reference solution, a test case, or the problem's time/memory/output limits, comparison mode or languages resets validation to `PENDING`.
- Old pending records are never converted to passed; teachers re-run validation (Library filter `?pendingValidation=true` lists published-but-pending problems).
- Strict publish gate: with the engine available, a problem publishes only when validation `PASSED` (`400 VALIDATION_REQUIRED`).

## Test double (tests only)
`packages/execution/testing/fake-judge0.ts` is an HTTP server that speaks Judge0's API (same endpoints, base64 fields, status ids, auth header) but **does not run code**: programs are directives such as `@echo`, `@sum`, `@tle`, `@compile_error`. It is used by the API/worker integration tests and by the Module 4 E2E run in environments without Judge0. Results from it are never presented as real execution. Real execution is tested by `packages/execution/tests/judge0.real.test.ts` (skipped unless `JUDGE0_URL` is set).
