# Architecture

## Overview
```
Browser ──► web (nginx, SPA) ──/api──► api (Express) ──► PostgreSQL (Prisma)
                                           └──────────► Redis (health now; BullMQ queues later)
Future: api ──enqueue──► Redis ──► worker ──► Judge0 (execution) / LLM (AI Judge) / SMTP (Mailpit)
```
Web and API are served from **one origin** (nginx proxy in Docker, Vite proxy in dev), so the session cookie is first-party and CORS is only a fallback.

## Monorepo
npm workspaces. `packages/shared` holds Zod schemas (`registerSchema`, `loginSchema`, …), role constants and API types. The API validates requests with the same schemas the web forms use, so client and server rules can't drift. The web compiles the shared package from source through a Vite alias; the API uses its compiled CommonJS output.

## Backend layers
- `config/env.ts`: zod-validated environment, fails fast on startup.
- `lib/`: prisma, redis, pino logger (secrets redacted), `AppError` helpers, audit writer.
- `middleware/`: `requireAuth`, `requireRole`, `validateBody`, rate limits, error and 404 handlers.
- `modules/<domain>/`: routes + services per domain. Implemented: `auth`, `account`, `student`, `teacher`, `users`, `admin-settings`, `health` (Modules 1–2); `problems`, `test-cases`, `tests`, `execution` (adapter only) (Module 3). Boundaries with a README only: `roles`, `submissions`, `ai-judge`, `analytics`, `email`.
- `modules/execution/execution.adapter.ts`: the `ExecutionEngine` interface Module 4 implements; Module 3 ships an "unavailable" engine so nothing is reported as validated.
- `lib/mailer.ts` + `lib/email-templates.ts`: SMTP via nodemailer, non-blocking; `lib/csv.ts`: CSV parse/export.
- `queues/README.md`: planned BullMQ queues.

## Prisma: engine-free client (Module 2 decision)
Prisma 6.19 with `engineType = "client"` and the `@prisma/adapter-pg` driver adapter (`src/lib/prisma.ts`). Queries are compiled in JS/WASM and run over `node-postgres`, so no Rust query-engine binary is needed at runtime. The reason: the development sandbox could not download Prisma engines, which blocked every database test in Module 1. With the adapter, all API tests run against a real PostgreSQL. `prisma migrate` (schema engine) still works normally on any machine with network access.

## Authentication design (decision)
Server-side sessions with an opaque cookie, not JWT. Reasons: instant revocation (logout, deactivation kill sessions immediately), no token in JS-readable storage, simple to audit.
- Token: 32 random bytes, sent as an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production).
- DB stores only `sha256(token)`, plus expiry, IP and user agent.
- Passwords: Argon2id. Login performs a dummy hash for unknown emails to equalise timing and returns one generic error.
- Authorization is enforced on the server by `requireRole`. Frontend guards only decide which screen to show.
- Admins log in only through `/admin/login` (`portal: "admin"`); admin accounts are created by the seed script, never by registration.
- Module 2 details: AUTHENTICATION_DOCUMENTATION.md, RBAC_DOCUMENTATION.md, SECURITY_IMPLEMENTATION.md.

## Frontend
React Router with three guarded areas, each with its own layout component:
- **Student**: top bar + pill navigation, open canvas (`StudentLayout`).
- **Teacher**: left "studio" rail (`TeacherLayout`).
- **Admin**: dense console with a live service-status strip (`AdminLayout`).
Monaco is bundled locally (`components/code/monaco-setup.ts`, no CDN) and lazy-loaded wherever a code editor appears. Module 3 pages are code-split per route (main bundle ≈ 147 kB gzip). Shared UI: toasts, skeletons, confirm dialog, tabs, safe Markdown renderer/editor.

## Defaults chosen (documented, reversible)
| Decision | Choice |
|---|---|
| Session vs JWT | DB sessions (above) |
| Rate limit store | In-memory, per instance; swap to Redis store when running >1 API replica |
| Email delivery | In-process, non-blocking; BullMQ `email` queue later |
| User deletion | Anonymising soft delete |
| Tailwind | v3.4 (stable with shadcn conventions) |
| shadcn/ui | Components written in shadcn style (cva + tailwind-merge) instead of running the CLI |
| IDs | cuid strings for users/sessions/audit, int for roles |
