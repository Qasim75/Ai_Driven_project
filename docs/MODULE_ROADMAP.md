# Module roadmap

| # | Module | Scope | Status |
|---|---|---|---|
| 1 | Foundation | Design system, landing, auth UI, 3 dashboards, Express API, Prisma schema, sessions, RBAC, Docker | Built (see report) |
| 2 | Auth, RBAC & user management | Email verification, reset, invitations, lockout, CSRF, account pages, admin user management, CSV import | Built (see MODULE_2_REPORT.md) |
| 3 | Problems & test cases | Problem studio, public/hidden test cases + bulk import, starter code, reference solutions + validation adapter, publish workflow, question bank, test builder, assignments, student problem access | Built (see MODULE_3_REPORT.md) |
| 4 | Execution engine | Judge0 + worker, `execution` queue, `ExecutionEngine` registered (strict publish gate), reference validation with history, attempts with server-side timer, submissions + per-case results, scoring (weights, all-or-nothing, best/last, penalties, limits), Run/Submit in workspace, teacher results | Built; real Judge0 run unverified (see MODULE_4_REPORT.md) |
| 5 | AI Judge | LLM review job: correctness reasoning, complexity, quality, hard-coding detection; admin AI config. Must never send hidden test cases or reference solutions to the LLM. | Next |
| 6 | Analytics | Student activity grid, teacher performance metrics, admin platform stats | Planned |
| 7 | Hardening & release | Redis rate-limit store, durable email queue, MFA, student groups, CI, load tests, deployment | Planned |
