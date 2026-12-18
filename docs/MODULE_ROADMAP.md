# Module roadmap

| # | Module | Scope | Status |
|---|---|---|---|
| 1 | Foundation | Design system, landing, auth UI, 3 dashboards, Express API, Prisma schema, sessions, RBAC, Docker | Built (see report) |
| 2 | Auth, RBAC & user management | Email verification, reset, invitations, lockout, CSRF, account pages, admin user management, CSV import | Built (see MODULE_2_REPORT.md) |
| 3 | Problems & test cases | Teacher problem CRUD (markdown statement, limits), visible/hidden test cases, draft/publish, tests & assignments | Next |
| 4 | Execution engine | Judge0 + worker service, `execution` queue, submissions, per-case results, Run/Submit in workspace | Planned |
| 5 | AI Judge | LLM review job: correctness reasoning, complexity, quality, hard-coding detection; admin AI config | Planned |
| 6 | Analytics | Student activity grid, teacher performance metrics, admin platform stats | Planned |
| 7 | Hardening & release | Redis rate-limit store, durable email queue, MFA, CI, load tests, deployment | Planned |
