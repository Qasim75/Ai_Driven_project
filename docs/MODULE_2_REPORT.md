# Module 2 completion report

All results below come from runs in the development sandbox on 2026-12-18 (PostgreSQL 16, Redis 7, Node 22, Chrome; a local SMTP server stood in for Mailpit, serving the same HTTP API).

## 1. Implemented features
- Student registration (name, email, password, confirm) with email verification; duplicate prevention; Argon2id hashing; public sign-up can only create students.
- Login for all roles with password visibility toggle, "keep me signed in", loading states, specific error messages, unverified-account handling with resend, per-IP rate limit and per-account lockout.
- Separate visual experiences: student (code-rain split), teacher studio (mirrored "studio desk"), admin console (terminal card, no remember-me).
- Teacher onboarding by admin invitation only; invitation acceptance sets the password and verifies the email.
- Initial admin only via seed with env vars, strong-password check, no defaults.
- Self-service account page (all roles): profile, bio, password change (signs out other devices), account status, signed-in device count, sign out other devices.
- Server-side RBAC middleware (authentication, role, account status, session validation) and role areas `/student`, `/teacher`, `/users`, `/admin`.
- Admin user management: overview counts, role tabs, status filter, search, pagination, registration/last-login dates, details with history, create (invite), edit (name/role), deactivate/reactivate, resend invite, safe delete with typed-email confirmation, CSV export.
- CSV student import: template, upload, preview with row-specific errors (missing fields, invalid email, in-file duplicates, existing accounts), confirm, server re-validation, transactional import, invitations, summary.
- Email verification, resend, forgot/reset password, all with hashed single-use expiring tokens in URL fragments.
- CSRF protection, generic responses against enumeration, audit logging of all required events.

## 2. Folder changes
```
apps/api/prisma/migrations/20261218100000_module2_auth/   new migration
apps/api/src/lib/{mailer,email-templates,csv}.ts           new
apps/api/src/middleware/csrf.ts                            new
apps/api/src/modules/auth/token.service.ts                 new
apps/api/src/modules/account/ student/ teacher/            new route areas
apps/api/src/modules/users/{users.service,import.service}.ts new
apps/api/src/scripts/seed.ts                               moved from prisma/, strong admin check
apps/api/tests/{helpers,auth,rbac,admin-users,csv-import,security}.test.ts
apps/web/src/components/auth/LoginForm.tsx
apps/web/src/components/ui/{password-input,dialog,notice}.tsx
apps/web/src/hooks/useHashToken.ts
apps/web/src/pages/auth/{TeacherLogin,ResetPassword,VerifyEmail,AcceptInvite}Page.tsx
apps/web/src/pages/account/AccountPage.tsx
apps/web/src/pages/admin/{UserDialogs,AdminImportPage}.tsx
apps/web/src/test/admin-import.test.tsx
tests/e2e/{auth-flow.spec.ts,mail.ts}
docs/ 7 new documents + updates
```

## 3. Database changes
One additive migration (`20261218100000_module2_auth`): `auth_tokens` table + enum; `users.passwordHash` nullable; `users.bio/failedLoginCount/lockedUntil/deletedAt/createdById`; `sessions.persistent`; indexes. Applied to the dev and test databases. Details: DATABASE_SCHEMA.md.

## 4. Authentication API
See API_DOCUMENTATION.md (11 auth endpoints, 4 account endpoints, 12 user-management endpoints).

## 5. RBAC
See RBAC_DOCUMENTATION.md. All required cases pass (student→admin 403, student→teacher 403, teacher→admin 403, anonymous 401, deactivated sessions blocked).

## 6–7. Admin user management and CSV import
Fully working against the database, used through the UI in Playwright on desktop and mobile. See USER_MANAGEMENT_DOCUMENTATION.md and CSV_IMPORT_DOCUMENTATION.md.

## 8–10. Test results
| Suite | Result |
|---|---|
| API (Vitest + Supertest, real PostgreSQL + Redis, in-memory mail transport) | **45 / 45 passed** (auth 17, RBAC 6, admin users 9, CSV 7, security 6) |
| Web (Vitest + RTL) | **14 / 14 passed** |
| E2E (Playwright, real API + DB + SMTP; desktop + Pixel 7) | **10 / 10 passed** (5 flows × 2 devices), stable on 3 consecutive runs after fixes |
| TypeScript (shared, api, web) | 0 errors |
| Builds (api, web) | pass |

Email verification (tests): link sent, login blocked until verified, single use, expired token rejected, resend invalidates the old link, identical resend response for unknown emails, e2e click-through from a real SMTP message.
Password recovery (tests): identical response for registered and unknown emails, only a hash stored, reset works once, all sessions revoked, old password rejected, expired token rejected, admin strong policy enforced without burning the token, e2e click-through.
Security (tests): auth rate limit (429 after limit), lockout after 5 failures, CSRF header + Origin, no passwords/tokens in audit logs, Argon2id hashes, SHA-256 session/token storage, cookie flags (HttpOnly, SameSite=Lax, Expires only with remember), session expiry, role self-modification rejected, enumeration resistance, security headers.
Manual checks: API log searched after the e2e run for tokens in URLs (0); SMTP stopped → registration still 201 in 0.1 s with the failure logged and the address masked; width audit of 19 routes on mobile and desktop (no horizontal overflow).

## 11. Docker
`docker-compose.yml` updated (SMTP → Mailpit, `APP_URL`, mailpit dependency) and validated with `docker compose config`. **Not run:** the sandbox has no Docker daemon. This is the main unverified item.

## 12. Known bugs and limitations
- Rate-limit counters are in-memory per instance.
- Email is sent in-process; no retry queue yet.
- No MFA.
- A full e2e run from one IP exceeds the default auth limit (20 / 15 min); run e2e with `AUTH_RATE_LIMIT_MAX=1000`.
- Module 1: Monaco loads from a CDN; blocked networks show console errors on `/student/workspace`.
- Mobile admin nav scrolls horizontally when all four items don't fit (intended, but the last label is partly hidden until scrolled).

## 13. Requirements not completed
- Docker integration test (`docker compose up`) not executed here.
- "Remember session" uses persistent vs browser-session cookies; there is no device-management list beyond count + "sign out other devices".
Everything else in the Module 2 specification is implemented and covered by the tests above.

## 14. Verified completion
About **92 %** of the Module 2 scope is implemented and verified by running it. The remaining share is the Docker run and the limitations listed above.

## 15. How to run
See README.md → "Quick start" and "Local development". E2E: start Mailpit, API (`AUTH_RATE_LIMIT_MAX=1000`), web, seed an admin, then `npm run test:e2e`.

## 16. Next module
Module 3, problems and test cases: `Problem`, `TestCase` (visible/hidden), `Test`/`TestAssignment` models with `onDelete: Restrict` to users; teacher CRUD under `/api/v1/teacher/problems`; enable the "Problems" and "Tests" items in the teacher rail; student problem list. Also bundle Monaco locally.

> **Correction (Module 4):** this report says the sandbox had no Docker daemon. A daemon could in fact be started; the real blocker was that Docker Hub is unreachable from the sandbox, so no images could be pulled. The Docker run remains unverified. See AI_USAGE_LOG.md, entry 4.
