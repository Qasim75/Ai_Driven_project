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
- `modules/<domain>/`: routes + services per domain. Implemented: `auth`, `users`, `admin-settings`, `health`. Boundaries with a README only: `roles`, `problems`, `test-cases`, `submissions`, `execution`, `ai-judge`, `analytics`, `email`.
- `queues/README.md`: planned BullMQ queues.

## Authentication design (decision)
Server-side sessions with an opaque cookie, not JWT. Reasons: instant revocation (logout, deactivation kill sessions immediately), no token in JS-readable storage, simple to audit.
- Token: 32 random bytes, sent as an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production).
- DB stores only `sha256(token)`, plus expiry, IP and user agent.
- Passwords: Argon2id. Login performs a dummy hash for unknown emails to equalise timing and returns one generic error.
- Authorization is enforced on the server by `requireRole`. Frontend guards only decide which screen to show.
- Admins log in only through `/admin/login` (`portal: "admin"`); admin accounts are created by the seed script, never by registration.

## Frontend
React Router with three guarded areas, each with its own layout component:
- **Student**: top bar + pill navigation, open canvas (`StudentLayout`).
- **Teacher**: left "studio" rail (`TeacherLayout`).
- **Admin**: dense console with a live service-status strip (`AdminLayout`).
Monaco is lazy-loaded on `/student/workspace` only.

## Defaults chosen (documented, reversible)
| Decision | Choice |
|---|---|
| Session vs JWT | DB sessions (above) |
| Rate limit store | In-memory, per instance; swap to Redis store when running >1 API replica |
| Tailwind | v3.4 (stable with shadcn conventions) |
| shadcn/ui | Components written in shadcn style (cva + tailwind-merge) instead of running the CLI |
| IDs | cuid strings for users/sessions/audit, int for roles |
