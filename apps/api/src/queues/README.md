# Background jobs (BullMQ)

| Queue | Producer | Consumer | Module | Status |
|---|---|---|---|---|
| `execution` | `modules/execution/queue.ts` (runs, submissions, reference validation) | `apps/worker` → Judge0 | 4 | **active** |
| `ai-judge` | submissions | AI judge worker | 5 | planned |
| `email` | auth | email worker → SMTP | 7 | planned (email is in-process today) |

The job contract (`ExecutionJob`, job ids, retry options) lives in `packages/execution/src/queue.ts` so the API and the worker can't drift. Queue keys use the `EXECUTION_QUEUE_PREFIX` (default `vn`; tests use `vntest`).
