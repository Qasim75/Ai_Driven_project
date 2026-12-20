# Module 1 completion report

## Verification results (sandbox, 2026-12-18)
| Check | Result |
|---|---|
| Shared package build | ✅ passes |
| Web typecheck (`tsc --noEmit`) | ✅ 0 errors |
| Web unit tests (Vitest + RTL) | ✅ 9/9 passed: route guards (4), login/register forms (4), landing (1) |
| Web production build | ✅ passes (main bundle 129 kB gzip, Monaco page split out) |
| Playwright: landing + anonymous guard | ✅ 4/4 passed (desktop + Pixel 7) |
| Console errors on public pages | ✅ 0 on `/`, `/login`, `/register`, `/forgot-password`, `/admin/login`, 404 |
| Init migration SQL on PostgreSQL 16 | ✅ applied, 5 tables created |
| Argon2id native module | ✅ loads and hashes |
| API typecheck | ⚠️ not run: needs a generated Prisma client (engine download blocked in sandbox) |
| API integration tests (16 cases) | ⚠️ written, not run: same reason |
| Playwright register→dashboard→logout flow | ⚠️ written, not run: needs the API |
| `docker compose up` | ⚠️ not run: no Docker daemon in sandbox |

## Known issues
- In-memory rate limiting is per API instance.
- Forgot-password page validates input but states that reset email is not live (Module 2).
- Admin "AI configuration" and "execution" settings are visible but locked until their modules exist.
- Student/teacher dashboards show honest empty states; there is no problem/submission data until Modules 3–4.

## Missing / unverified requirements
- Server-side tests, API typecheck, Docker run and full e2e: implemented, still to be run on a networked machine.
- Email verification and password reset: prepared (schema field, UI), implemented in Module 2 by design.

## Completion estimate
Implementation of the Module 1 scope: ~90%. Verified by actually running it: ~65%. The gap is the API/Docker checks listed above.

## Next steps
1. On your machine: `npm install && npm run db:generate -w @vn/api && npm run typecheck`, then run the API tests and `docker compose up --build`; fix anything they surface and update AI_USAGE_LOG.md.
2. Module 2: SMTP mailer for Mailpit, `VerificationToken` / `PasswordResetToken` tables, `email` BullMQ queue and worker, verify and reset endpoints, wire the forgot-password page.

> **Correction (Module 4):** this report says the sandbox had no Docker daemon. A daemon could in fact be started; the real blocker was that Docker Hub is unreachable from the sandbox, so no images could be pulled. The Docker run remains unverified. See AI_USAGE_LOG.md, entry 4.
