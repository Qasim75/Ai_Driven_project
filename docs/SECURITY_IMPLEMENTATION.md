# Security implementation (Module 2)

## Controls
| Area | Implementation |
|---|---|
| Password storage | Argon2id (`argon2` library defaults); never logged, never returned |
| Password policy | Shared zod schemas; stronger admin policy; enforced on register, reset, invite acceptance, password change and seed |
| Sessions | 32-byte random token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` when `COOKIE_SECURE=true`); only SHA-256 stored; expiry, revocation, last-seen tracking |
| Session invalidation | Logout (one), password change (others), password reset (all), deactivation (all), role change (all), deletion (all) |
| Account status | Checked on every authenticated request |
| Brute force | Per-IP auth rate limit (20 / 15 min) + per-account lockout (5 failures → 15 min) |
| Enumeration | Identical response and similar timing for unknown email vs wrong password; generic responses for forgot-password and resend-verification. Known exceptions: registration returns 409 for a taken email (needed for usability), and a lockout message appears only after 5 failures on a real account |
| CSRF | SameSite=Lax cookie **plus** a required `X-VN-CSRF: 1` header on non-GET requests and an Origin allow-list check. HTML forms can't send custom headers, and cross-origin `fetch` with one needs a CORS preflight that the allow-list rejects |
| Tokens | Hashed at rest, single use, short expiry, sent in URL fragments, removed from the address bar after reading |
| Input validation | zod on every body; strict schemas on profile/admin updates so unknown fields (e.g. `role`) are rejected |
| Authorization | Server-side `requireAuth` / `requireRole` on every protected route (RBAC_DOCUMENTATION.md) |
| Headers | helmet (nosniff, frame options, CSP defaults for the API, HSTS when served over HTTPS), `x-powered-by` removed |
| Errors | Central handler, no stack traces in responses, validation details are field + message only |
| Logging | pino with redaction of cookies, auth headers, passwords and tokens; email addresses masked in mail logs |
| Audit | Login success/failure/lockout, logout, registration, verification, reset request/complete, invitation acceptance, profile/password changes, all admin user actions, CSV import/export. No secrets in metadata (tested) |
| CSV | Formula-injection neutralised on export, rejected on import |
| Secrets | Only env vars; no defaults for passwords; `.env` git-ignored; frontend contains no secrets |

## OWASP review (authentication-related)
| Risk | Status |
|---|---|
| A01 Broken access control | Server-side RBAC on all routes, tested per role; admins can't escalate others or themselves |
| A02 Cryptographic failures | Argon2id; SHA-256 for high-entropy tokens; TLS expected in production (`COOKIE_SECURE=true`) |
| A03 Injection | Prisma parameterised queries; zod validation; CSV formula injection handled |
| A04 Insecure design | Invitation-only teachers; no public admin creation; safe delete keeps history |
| A05 Misconfiguration | Env validation fails fast; no default credentials |
| A07 Identification & auth failures | Lockout, rate limits, session expiry/revocation, generic errors, MFA **not** implemented (listed as a limitation) |
| A09 Logging failures | Structured logs + audit table, secrets redacted |

## Evidence
Automated: `apps/api/tests/security.test.ts` (rate limit returns 429 after the limit, lockout, CSRF header + Origin, no secrets in audit logs, headers/error shape, health) plus checks in the auth and RBAC suites. During the e2e run, the API log was searched for `token=` and plain password fields: 0 matches.

## Limitations
- Rate limiting uses an in-memory store per API instance; use a Redis store with more than one replica.
- No multi-factor authentication.
- No "pwned password" check.
- Emails are sent in-process (non-blocking), not yet through a durable queue; a crash between commit and send loses that email (the user can request it again).
