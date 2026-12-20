# Module roadmap

| # | Module | Scope | Status |
|---|---|---|---|
| 1 | Foundation | Design system, landing, auth UI, 3 dashboards, Express API, Prisma schema, sessions, RBAC, Docker | Built (see report) |
| 2 | Auth, RBAC & user management | Email verification, reset, invitations, lockout, CSRF, account pages, admin user management, CSV import | Built (see MODULE_2_REPORT.md) |
| 3 | Problems & test cases | Problem studio, public/hidden test cases + bulk import, starter code, reference solutions + validation adapter, publish workflow, question bank, test builder, assignments, student problem access | Built (see MODULE_3_REPORT.md) |
| 4 | Execution engine | Judge0 + worker, `execution` queue, implement `ExecutionEngine` and register it (turns on the strict publish gate), validate pending reference solutions, attempts with duration timer, submissions + per-case results, scoring (weights, all-or-nothing, best/last, penalties, submission limits), Run/Submit in workspace | Next |
| 5 | AI Judge | LLM review job: correctness reasoning, complexity, quality, hard-coding detection; admin AI config | Planned |
| 6 | Analytics | Student activity grid, teacher performance metrics, admin platform stats | Planned |
| 7 | Hardening & release | Redis rate-limit store, durable email queue, MFA, student groups, CI, load tests, deployment | Planned |
