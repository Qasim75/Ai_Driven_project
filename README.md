# Violet Nexus – AI Coding Arena

Online Code Judge Platform · semester project for **AI-Driven Software Development**.

Teachers publish programming problems, students solve them in a browser editor, submissions are run against test cases and reviewed by an AI Judge, and admins run the platform. This repository currently contains **Module 1: the foundation** (UI design system, three role workspaces, backend, database, authentication, Docker). See [docs/MODULE_ROADMAP.md](docs/MODULE_ROADMAP.md).

> Code execution and the AI Judge are **not implemented yet**. They are planned for Modules 4 and 5.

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
cp .env.example .env            # set POSTGRES_PASSWORD and the SEED_ADMIN_* values
docker compose up --build
docker compose exec api node dist/scripts/seed.js   # roles, settings, first admin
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
Admin login is at `/admin/login` (separate from `/login`). Students and teachers self-register at `/register`; admin accounts cannot be self-registered.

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
npx playwright install chromium && npm run test:e2e   # needs API + web dev servers running
```
API tests use `DATABASE_URL` pointing at a separate test database (default `postgresql://judge:judge_dev_pw@localhost:5432/judge_test`); run `npx -w @vn/api prisma migrate deploy` against it first. **They wipe that database.**

## Troubleshooting
- **API exits with "Invalid environment configuration"**: a required variable is missing; the message lists which.
- **`@prisma/client did not initialize`**: run `npm run db:generate -w @vn/api`.
- **Login works but you get bounced back to /login**: the session cookie is `SameSite=Lax`, `Secure` only when `COOKIE_SECURE=true`. Over plain http keep it `false`, and use the same origin (Vite proxy / nginx) for web and API.
- **Health returns 503**: Postgres or Redis is down. `docker compose ps` shows which.
- **Admin gets "must sign in through the admin portal"**: use `/admin/login`.
