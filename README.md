# Violet Nexus – AI Coding Arena

Online Code Judge Platform · semester project for **AI-Driven Software Development**.

Teachers publish programming problems, students solve them in a browser editor, submissions are run against test cases and reviewed by an AI Judge, and admins run the platform. Built so far: **Module 1** (UI design system, three role workspaces, backend, database, Docker) **Module 2** (authentication, email verification, password recovery, invitations, RBAC, admin user management, CSV student import) **Module 3** (problem studio, public/hidden test cases with CSV/JSON/ZIP import, starter code, reference solutions, publish workflow, question bank, test builder, assignments, student problem access) and **Module 4** (self-hosted Judge0 execution engine, BullMQ worker, Run code with custom input, graded submissions with per-case results, reference-solution validation, timed attempts, scoring with weights/penalties/best-last, teacher results). See [docs/MODULE_ROADMAP.md](docs/MODULE_ROADMAP.md).

> The AI Judge is **not implemented yet** (Module 5). Code execution needs Judge0, which requires a Linux host with cgroup v1 (docs/JUDGE0_SETUP.md). Without Judge0 the platform still runs: Run/Submit return a clear "unavailable" message and reference validation stays *pending*, never passed.

## Stack
React 18 · TypeScript · Vite · Tailwind CSS · shadcn-style components (cva) · Framer Motion · Lucide · Monaco ·
Node 22 · Express · Prisma 6 (engine-free client) · PostgreSQL 16 · Redis 7 · BullMQ · Judge0 CE 1.13.1 · Docker Compose · Mailpit · Vitest · React Testing Library · Playwright

## Repository layout
```
apps/api        Express + Prisma API (/api/v1)
apps/worker     BullMQ execution worker (talks to Judge0)
apps/web        React SPA (Vite)
packages/shared Zod schemas + types shared by API and web
packages/execution Judge0 client, verdicts, output comparison, scoring (API + worker)
infra/          nginx config for the web container
tests/e2e       Playwright end-to-end tests
docs/           Architecture, schema, API, design system, roadmap, AI log
```

## Quick start (Docker)
```bash
cp .env.example .env            # set POSTGRES_PASSWORD, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD (12+ chars, upper, lower, number, symbol)
                                # and the four JUDGE0_* secrets (openssl rand -hex 32)
docker compose up --build       # postgres, redis, mailpit, api, web, worker, judge0-server/-workers/-db/-redis
docker compose exec api node dist/scripts/seed.js   # roles, settings, first admin; then remove SEED_ADMIN_PASSWORD from .env
```
- Web: http://localhost:8080 · API: http://localhost:4000/api/v1/health · Mailpit: http://localhost:8025
- Migrations run automatically when the API container starts (`prisma migrate deploy`).
- Judge0 has no public port. Check it from **Admin → Dashboard → system health** (languages verified, worker count, queue). Setup, Windows/WSL2 notes and troubleshooting: [docs/JUDGE0_SETUP.md](docs/JUDGE0_SETUP.md).

## Local development (without Docker for the apps)
```bash
npm install
docker compose up -d postgres redis mailpit
cp apps/api/.env.example apps/api/.env       # point DATABASE_URL at the compose postgres
npm run db:migrate                            # prisma migrate dev
npm run db:seed
npm run dev:api                               # :4000
npm run dev:web                               # :5173, proxies /api to :4000
# Code execution (optional; needs a cgroup-v1 Linux host for Judge0):
docker compose -f docker-compose.yml -f docker-compose.judge0-dev.yml up -d judge0-server judge0-workers
# then set JUDGE0_URL=http://127.0.0.1:2358 and JUDGE0_AUTH_TOKEN in apps/api/.env and apps/worker/.env
cp apps/worker/.env.example apps/worker/.env
npm run dev:worker
```
Windows (PowerShell): the same npm commands work; use `Copy-Item` instead of `cp`. Judge0 itself needs Linux (VM or WSL2, see JUDGE0_SETUP.md).
Sign-in pages: students `/login`, teachers `/teacher/login`, admins `/admin/login`. Only students can self-register (`/register`). Teachers are invited from **Admin → Users → Create user**, and students can also be bulk-imported from CSV. All emails (verification, reset, invitations) appear in Mailpit at http://localhost:8025.

## Migrations
| Task | Command |
|---|---|
| Create a migration after editing `schema.prisma` | `npm run db:migrate -- --name <change>` |
| Apply migrations (prod/CI) | `npm run db:deploy` |
| Regenerate client | `npm run db:generate -w @vn/api` |
| Reset dev DB | `npx -w @vn/api prisma migrate reset` |

Module 4 adds `20261220100000_module4_execution` (new tables/enums, additive) and `20261220110000_module4_execution_setting` (turns the `execution.enabled` setting on). Existing databases: `npm run db:deploy` (or restart the API container). No earlier migration was edited.

## Tests
```bash
npm run typecheck
npm test                       # execution lib, API (needs Postgres+Redis; DB judge_test), worker, web unit tests
npm run test:judge0            # REAL Judge0 tests, all 5 languages (needs JUDGE0_URL; skipped otherwise)
npx playwright install chromium
# E2E needs Mailpit, the API (with a raised auth limit) and the web dev server, plus a seeded admin:
AUTH_RATE_LIMIT_MAX=1000 npm run dev:api & npm run dev:web &
E2E_ADMIN_EMAIL=... E2E_ADMIN_PASSWORD=... npm run test:e2e
```
Module 4 E2E (`tests/e2e/module4.spec.ts`) runs only with `E2E_EXECUTION=1` against an API + worker connected to Judge0 (`E2E_REAL_JUDGE0=1` for a real Judge0; without it the spec expects the test double started by `npx tsx packages/execution/testing/serve-fake-judge0.ts`, which does not execute code). The Module 3 authoring flow needs a stack **without** an engine, so run the two suites against separate API configurations.

API/worker integration tests replace only Judge0 with an HTTP test double (`packages/execution/testing/fake-judge0.ts`); Redis, BullMQ, the worker and PostgreSQL are real. API tests use `DATABASE_URL` pointing at a separate test database (default `postgresql://judge:judge_dev_pw@localhost:5432/judge_test`); run `npx -w @vn/api prisma migrate deploy` against it first. **They wipe that database.** Worker tests use `TEST_DATABASE_URL` (default the same `judge_test`). Both refuse to run unless the database name ends in `_test`.

## Troubleshooting
- **API exits with "Invalid environment configuration"**: a required variable is missing; the message lists which.
- **`@prisma/client did not initialize`**: run `npm run db:generate -w @vn/api`.
- **Login works but you get bounced back to /login**: the session cookie is `SameSite=Lax`, `Secure` only when `COOKIE_SECURE=true`. Over plain http keep it `false`, and use the same origin (Vite proxy / nginx) for web and API.
- **Health returns 503**: Postgres or Redis is down. `docker compose ps` shows which.
- **"This account signs in through the admin portal"**: use `/admin/login`.
- **No emails arrive**: open Mailpit (http://localhost:8025); check `SMTP_HOST`/`SMTP_PORT`. Failed deliveries are logged as `email delivery failed` without the message body.
- **"Verify your email address before signing in"**: open the newest verification email, or use "Resend verification email" on the login page.
- **Account locked**: wait 15 minutes, reset the password, or ask an admin to deactivate and reactivate the account.
- **Run/Submit say "Code execution is unavailable"**: Judge0 isn't reachable or a language id didn't verify (Admin → Dashboard), or `execution.enabled` is off. See JUDGE0_SETUP.md → Troubleshooting.
- **Submissions stay "Queued"**: the worker isn't running (`docker compose ps worker`). After 10 minutes they are marked "Timed out in the execution queue" and don't count.
- **Email links open with "Link incomplete"**: the token is in the part after `#`; some mail clients drop it. Copy the full link.

## Documentation
docs/ARCHITECTURE.md · EXECUTION_ENGINE_DOCUMENTATION.md · JUDGE0_SETUP.md · SCORING_DOCUMENTATION.md · MODULE_4_REPORT.md · PROBLEM_MANAGEMENT.md · TEST_CASE_MANAGEMENT.md · TEST_BUILDER_DOCUMENTATION.md · STUDENT_ACCESS_DOCUMENTATION.md · DATABASE_SCHEMA.md · API_DOCUMENTATION.md · AUTHENTICATION_DOCUMENTATION.md · RBAC_DOCUMENTATION.md · USER_MANAGEMENT_DOCUMENTATION.md · CSV_IMPORT_DOCUMENTATION.md · SECURITY_IMPLEMENTATION.md · UI_DESIGN_SYSTEM.md · MODULE_ROADMAP.md · MODULE_1_REPORT.md · MODULE_2_REPORT.md · MODULE_3_REPORT.md · AI_USAGE_LOG.md
