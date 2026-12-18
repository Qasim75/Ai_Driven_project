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
