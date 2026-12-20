# Violet Nexus – AI Coding Arena

Online Code Judge Platform · semester project for **AI-Driven Software Development**.

Teachers publish programming problems, students solve them in a browser editor, submissions are run against test cases and reviewed by an AI Judge, and admins run the platform. Built so far: **Module 1** (UI design system, three role workspaces, backend, database, Docker) **Module 2** (authentication, email verification, password recovery, invitations, RBAC, admin user management, CSV student import) and **Module 3** (problem studio, public/hidden test cases with CSV/JSON/ZIP import, starter code, reference solutions, publish workflow, question bank, test builder, assignments, student problem access). See [docs/MODULE_ROADMAP.md](docs/MODULE_ROADMAP.md).

> Code execution and the AI Judge are **not implemented yet** (Modules 4 and 5). Reference solutions are therefore never reported as validated; see docs/PROBLEM_MANAGEMENT.md.

## Stack
React 18 · TypeScript · Vite · Tailwind CSS · shadcn-style components (cva) · Framer Motion · Lucide · Monaco ·
Node 22 · Express · Prisma 5 · PostgreSQL 16 · Redis 7 · Docker Compose · Mailpit · Vitest · React Testing Library · Playwright

## Repository layout
```
apps/api        Express + Prisma API (/api/v1)
apps/web        React SPA (Vite)
packages/shared Zod schemas + types shared by API and web
infra/          nginx config for the web container
tests/e2e       Playwright end-to-end tests
docs/           Architecture, schema, API, design system, roadmap, AI log
```

## Quick start (Docker)
```bash
cp .env.example .env            # set POSTGRES_PASSWORD, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD (12+ chars, upper, lower, number, symbol)
docker compose up --build
docker compose exec api node dist/scripts/seed.js   # roles, settings, first admin; then remove SEED_ADMIN_PASSWORD from .env
```
- Web: http://localhost:8080 · API: http://localhost:4000/api/v1/health · Mailpit: http://localhost:8025
- Migrations run automatically when the API container starts (`prisma migrate deploy`).

## Local development (without Docker for the apps)
```bash
npm install
docker compose up -d postgres redis mailpit
cp apps/api/.env.example apps/api/.env       # point DATABASE_URL at the compose postgres
npm run db:migrate                            # prisma migrate dev
npm run db:seed
npm run dev:api                               # :4000
npm run dev:web                               # :5173, proxies /api to :4000
```
Sign-in pages: students `/login`, teachers `/teacher/login`, admins `/admin/login`. Only students can self-register (`/register`). Teachers are invited from **Admin → Users → Create user**, and students can also be bulk-imported from CSV. All emails (verification, reset, invitations) appear in Mailpit at http://localhost:8025.

## Migrations
| Task | Command |
|---|---|
| Create a migration after editing `schema.prisma` | `npm run db:migrate -- --name <change>` |
| Apply migrations (prod/CI) | `npm run db:deploy` |
| Regenerate client | `npm run db:generate -w @vn/api` |
| Reset dev DB | `npx -w @vn/api prisma migrate reset` |

## Tests
```bash
npm run typecheck
npm test                       # API (needs Postgres+Redis; DB judge_test) + web unit tests
npx playwright install chromium
# E2E needs Mailpit, the API (with a raised auth limit) and the web dev server, plus a seeded admin:
AUTH_RATE_LIMIT_MAX=1000 npm run dev:api & npm run dev:web &
E2E_ADMIN_EMAIL=... E2E_ADMIN_PASSWORD=... npm run test:e2e
```
API tests use `DATABASE_URL` pointing at a separate test database (default `postgresql://judge:judge_dev_pw@localhost:5432/judge_test`); run `npx -w @vn/api prisma migrate deploy` against it first. **They wipe that database.**

## Troubleshooting
- **API exits with "Invalid environment configuration"**: a required variable is missing; the message lists which.
- **`@prisma/client did not initialize`**: run `npm run db:generate -w @vn/api`.
- **Login works but you get bounced back to /login**: the session cookie is `SameSite=Lax`, `Secure` only when `COOKIE_SECURE=true`. Over plain http keep it `false`, and use the same origin (Vite proxy / nginx) for web and API.
- **Health returns 503**: Postgres or Redis is down. `docker compose ps` shows which.
- **"This account signs in through the admin portal"**: use `/admin/login`.
- **No emails arrive**: open Mailpit (http://localhost:8025); check `SMTP_HOST`/`SMTP_PORT`. Failed deliveries are logged as `email delivery failed` without the message body.
- **"Verify your email address before signing in"**: open the newest verification email, or use "Resend verification email" on the login page.
- **Account locked**: wait 15 minutes, reset the password, or ask an admin to deactivate and reactivate the account.
- **Email links open with "Link incomplete"**: the token is in the part after `#`; some mail clients drop it. Copy the full link.

## Documentation
docs/ARCHITECTURE.md · PROBLEM_MANAGEMENT.md · TEST_CASE_MANAGEMENT.md · TEST_BUILDER_DOCUMENTATION.md · STUDENT_ACCESS_DOCUMENTATION.md · DATABASE_SCHEMA.md · API_DOCUMENTATION.md · AUTHENTICATION_DOCUMENTATION.md · RBAC_DOCUMENTATION.md · USER_MANAGEMENT_DOCUMENTATION.md · CSV_IMPORT_DOCUMENTATION.md · SECURITY_IMPLEMENTATION.md · UI_DESIGN_SYSTEM.md · MODULE_ROADMAP.md · MODULE_1_REPORT.md · MODULE_2_REPORT.md · MODULE_3_REPORT.md · AI_USAGE_LOG.md
