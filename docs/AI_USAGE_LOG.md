# AI usage log

## Entry 1: Module 1 foundation
- **Date:** 2026-12-18
- **AI tool and model:** Claude (Anthropic), model Claude Opus 5.5, used through the Claude app with a sandboxed Linux workspace
- **Task:** Implement Module 1 (foundation and Violet Nexus UI) of the Online Code Judge Platform
- **Prompt:** The full "MODULE 1: COMPLETE PROJECT FOUNDATION & PREMIUM PURPLE UI DESIGN" specification (stack, colour palette, pages, backend, database, auth, Docker, docs, quality rules, 10-phase execution plan, final report), plus the link to the empty repository `github.com/Qasim75/Ai_Driven_project`.
- **Summary of generated work:** npm-workspace monorepo; shared Zod package; Express API with env validation, helmet, CORS, rate limits, pino logging, error handling, `/api/v1` health/auth/users/admin routes; Prisma schema (User, Role, Session, AuditLog, PlatformSetting) and init migration; Argon2id + DB-session auth with server-side RBAC; React SPA with landing, login/register/forgot/admin-login, distinct student/teacher/admin layouts, admin user management and settings, Monaco scratch workspace; Dockerfiles, compose with Postgres/Redis/Mailpit and health checks; Vitest, RTL and Playwright tests; docs.

### Issues found (verified during this session)
1. **Production build failed**: Vite/Rollup could not see named exports (`ROLE_HOME`) from the shared package's CommonJS build.
2. **Console errors on every anonymous page load**: the SPA's startup call to `/auth/me` returned 401, which browsers log as an error (found by a Playwright check that collects console errors).
3. **React Router v7 future-flag warnings** printed in tests and the browser console.
4. **Playwright's bundled browser didn't match** the installed Playwright version in the sandbox (environment issue, not a project bug).
5. **Prisma engines could not be downloaded** in the sandbox (network block on `binaries.prisma.sh`), so the Prisma client could not be generated and the API tests and typecheck could not run there.

### Corrections made
1. Added a Vite alias so the web app compiles `@vn/shared` from its TypeScript source; the build then passed.
2. Added `GET /auth/session` (200 with `user` or `null`) and switched the SPA to it; re-ran the check: 0 console errors on 6 public routes, desktop and mobile.
3. Enabled `v7_startTransition` and `v7_relativeSplatPath` on the routers; warnings gone.
4. Ran the e2e checks with the system Chrome through a temporary config (not committed).
5. Not fixable in the sandbox: wrote the init migration SQL in Prisma's format and applied it to a real PostgreSQL 16 to confirm it is valid; API tests are written but **must be run on a machine with normal network access** (see completion report).

## Entry 2: Module 2 authentication, RBAC & user management
- **Date:** 2026-12-18
- **AI tool and model:** Claude (Anthropic), model Claude Opus 5.5, in the Claude app with a sandboxed Linux workspace (PostgreSQL 16, Redis 7, Node 22, Chrome)
- **Task:** Implement Module 2 on top of the existing Module 1 codebase
- **Prompt:** The full "MODULE 2: COMPLETE AUTHENTICATION, AUTHORIZATION & USER MANAGEMENT SYSTEM" specification (student/teacher/admin auth, RBAC, admin user management, CSV import, email verification, password recovery, sessions & security, audit logging, frontend, database/API, tests, documentation, 11-phase plan, final report).
- **Summary of generated work:** migration `module2_auth` (AuthToken table, lockout/soft-delete/invite fields); Prisma moved to the engine-free client with the `pg` adapter; SMTP mailer (non-blocking) and email templates; token service (hashed, single-use, expiring); login with portals, remember-me, lockout; registration with verification; forgot/reset; teacher/student invitations; account self-service; student/teacher/admin route areas; CSRF guard; admin user CRUD with safe delete; CSV preview/commit/export; new auth pages per role, account page, admin users panel with dialogs, CSV import wizard; 45 API tests, 14 web tests, 5 Playwright flows on 2 devices; 8 documents.

### Issues found (verified during this session)
1. **Prisma engines still not downloadable** in the sandbox, which blocked all database work in Module 1.
2. **Validation errors returned 500 instead of 400.** The shared package loads its own zod copy, so `instanceof ZodError` in the API's error handler was false. Found by the first test run (4 failing tests).
3. **Email-link pages failed in development.** React StrictMode calls state initialisers twice, and the token hook cleared `#token` from the URL inside the initialiser, so the second call saw no token. Found by the Playwright verify-email flow.
4. **Global API rate limit too low** (300 per 15 min). During e2e, `/auth/session` got 429, and the SPA then treated the user as signed out and redirected to login.
5. **Mobile layout overflow.** The admin header (logo + 4 nav items + user menu) was 496 px wide on a 412 px screen, so taps on the import page landed on the wrong element. Found by a Playwright mobile run, confirmed with a width audit script.
6. jsdom has no `File.text()`, so the import page's file reading failed in unit tests (real browsers support it).
7. Test-only selector issues in the e2e suite (`getByLabel("Password")` also matched the "Show password" button; ambiguous text matches).
8. **Module 1 issue noticed, not fixed:** the Monaco editor loads from cdn.jsdelivr.net, which produces console errors where that CDN is blocked.

### Corrections made
1. Moved to Prisma 6.19 `engineType = "client"` with `@prisma/adapter-pg` (needs no engine binary at runtime). Migration SQL was applied with psql; the client was generated with the binary-download step bypassed. All API tests then ran against real PostgreSQL.
2. Error handler duck-types ZodError (`name === "ZodError"` + `issues` array). 45/45 API tests pass.
3. Made the hook's initialiser pure and moved the URL cleanup into `useEffect`.
4. Raised the default to 1000; the auth provider now has an `error` state, and route guards show a retry screen instead of logging users out. Added a unit test.
5. Admin and student headers now wrap on small screens; width audit across 19 routes × 2 devices shows no overflow.
6. Read files with `FileReader`.
7. Used exact label and role/row selectors.
8. Recorded in MODULE_2_REPORT.md as a known issue for a later module.

## Entry 3: Module 3 problem management, test cases and test builder
- **Date:** 2026-12-20
- **AI tool and model:** Claude (Anthropic), model Claude Opus 5.5, in the Claude app with a sandboxed Linux workspace (PostgreSQL 16, Redis 7, Node 22, Chrome)
- **Task:** Implement Module 3 on top of the Module 2 codebase
- **Prompt:** The full "MODULE 3: COMPLETE PROBLEM MANAGEMENT, TEST CASE MANAGEMENT & TEST BUILDER" specification (problem studio, creation system, public/hidden test case manager with CSV/JSON/ZIP import, reference solutions with a validation adapter, starter code, publication workflow, question bank, test builder, assignments, student interface, database, API, UI, security, testing, documentation, 14-phase workflow, 20-point report).
- **Summary of generated work:** additive migration with 7 tables and 11 enums; problems/test-cases/tests modules with ownership checks and separate teacher/bank/student serializers; CSV/JSON/ZIP test-case parser with templates; execution-engine adapter and readiness checklist with honest pending validation; test builder with assignments, access codes and hashed passwords; student endpoints for tests, joining and problems; teacher Problem Studio (library, step-based create, 9-tab editor, test case manager, import dialog, question bank), test builder UI, student test/problem/library pages; locally bundled Monaco; safe Markdown with tables and math; toasts, skeletons, confirm dialogs; 39 API tests, 9 web tests, 2 Playwright flows; documentation.

### Issues found (verified during this session)
1. **Prisma's experimental WASM migration engine** (driver-adapter mode) failed on this database with `Column type 'name' could not be deserialized`, so it couldn't generate or check migrations.
2. **Main JavaScript bundle grew from 129 kB to 304 kB gzip** after adding Markdown/KaTeX and the new pages.
3. **Mobile overflow on the teacher dashboard** (416 px on a 412 px screen): a CSS grid without an explicit column template let its single column grow to the longest problem title. Found by a screenshot/width audit script.
4. **Locked published problems still accepted typing** in the Markdown editors (changes were discarded, but the field looked editable). Found while reviewing screenshots.
5. Test-infrastructure gaps: the Supertest helper had no `put` method; two e2e selector problems in my own spec (two "Saved." toasts on screen at once, and a stray line typing into a field on the wrong page).
6. Carried over from Module 1 and fixed here because Module 3 needs code editors: Monaco loaded from cdn.jsdelivr.net.

### Corrections made
1. Removed the experiment; wrote the migration SQL by hand in Prisma's format, applied it to the dev and test databases with psql, and validated it by running the generated client against it in all 84 API tests.
2. Route-level code splitting for every Module 3 page → main bundle 147 kB gzip; Monaco and KaTeX load only where used.
3. `grid-cols-1` + `min-w-0` on the dashboard grid (and the other Module 3 grids); re-measured: 412 = 412 px.
4. Added `readOnly` support to the Markdown editor and hid Save on locked content tabs.
5. Added `put` to the helper; used `.last()` for the toast and removed the stray line.
6. Monaco is now bundled locally (core editor + Python/C/C++/Java/JavaScript highlighters, local web worker); the e2e test asserts zero CDN requests.
