# Security implementation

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

## Module 3 additions
| Area | Implementation | Evidence |
|---|---|---|
| Hidden test isolation | Separate serializers per audience (`problem.serializers.ts`): teacher (full), bank (no hidden/reference/notes), student (explicit allowlist). Student queries select only `isHidden: false` cases. | `student-access.test.ts` sentinel sweep over all student endpoints incl. manipulated queries; exact key-set assertions; e2e capture of every student API response + HTML; bundle and log grep (0 hits) |
| Ownership | `loadManagedProblem` / `loadOwnedTest`: author or admin only; bank problems 403 for others, private ones 404 | `problems.test.ts` (other teacher can't edit/see cases), `tests-builder.test.ts` (tests private) |
| Role checks | `/teacher/*` authoring: TEACHER+ADMIN; `/teacher/overview`: TEACHER; `/student/*`: STUDENT | Student → teacher APIs 403, teacher → student APIs 403, anonymous 401 |
| Student authorization | 404 (not 403) for unassigned tests and unauthorized problems; problems only after joining and opening (server time) | `student-access.test.ts` |
| Access codes | Server-generated with `crypto.randomInt`, unambiguous alphabet, unique index; same error for unknown and disabled codes; regenerate anytime before closing | tests for generic error and regeneration |
| Test passwords | Argon2id hash, never serialized (`hasPassword` only) | `tests-builder.test.ts` checks the stored hash and the response |
| Rate limiting | Sensitive limiter (per IP) on join, join-by-code, test-case import and reference validation | `student-access.test.ts` (429 after limit) |
| Markdown XSS | No raw HTML rendering; unsafe URLs stripped; links `noopener noreferrer` | `markdown.test.tsx` |
| Import validation | zod per row, strict format parsers, all-or-nothing commit, 5 MB file / 8 MB body, ZIP file-count and uncompressed-size checks before decompressing, UTF-8 check | `test-cases.test.ts` |
| Input validation | zod on every body and query; strict update schemas (no `authorId`, `status`, … via PATCH) | `problems.test.ts` |
| Data integrity | `RESTRICT` on problem↔test and all user links; content locked after publish; transactions for multi-row changes | `problems.test.ts` (delete/archive rules) |
| Honest validation | No code path sets `PASSED` without a registered execution engine | `problems.test.ts` (pending without engine, pass/fail through a test double) |
| Logs | Request logs contain no bodies; e2e sentinel strings never appear in the API log | grep (0 hits) |

## Module 4 additions (execution)
| Area | Implementation | Evidence |
|---|---|---|
| Sandboxed execution only | Code runs only in Judge0's isolate sandbox. The API/worker never use `child_process`, `eval` or a shell on submitted code. | `grep -rn "child_process\|eval(" apps/api/src apps/worker/src packages/execution/src` → 0 hits |
| Judge0 isolation | No published port; `judge0-db`/`judge0-redis` on an `internal: true` network; API token required (`X-Auth-Token`); network, callbacks, compiler options, CLI args, additional files disabled; per-submission CPU/wall/memory/process/file-size limits; only the two Judge0 containers are privileged | `docker-compose.yml` (validated with `docker compose config`; **not run**) |
| Hidden data | Expected outputs never sent to Judge0 (comparison in our code); hidden program output never stored; student serializers allowlist hidden results to ordinal/status/time/memory; reference solutions and hidden cases are never sent to students or any external LLM | `execution.test.ts`: sentinel checks on submit/list/detail/attempt responses, exact key-set assertion for hidden results, `expected_output` absent from every Judge0 request, DB check that hidden `stdoutPreview` is null; e2e capture of every student API response + HTML (0 leaks) |
| Authorization | Students see only their own runs/submissions (404 otherwise); problem/test access re-checked on every run/submit (assignment JOINED, published, attempt in progress, deadline, language); teacher result endpoints owner-or-admin | `execution.test.ts` (other student 404, unjoined 404, other teacher 404, student → teacher 403) |
| Abuse limits | per-user rate limits, pending-job caps, queue size cap, 512 KB body limit (413), source/stdin size limits, admin kill switch | `execution.test.ts` (429 pending, 413, kill switch) |
| Integrity | idempotency key + deterministic job ids; conditional claims; transactional result writes; attempt row lock for limits and score recompute; server-time deadlines | worker + API tests (duplicate jobs, concurrent completions, deadline) |
| Honest states | Engine unavailable → 503 and nothing recorded; infra failure → INTERNAL_ERROR (not counted) or validation PENDING; never PASSED without a full successful run | tests for each path |
| Logs | ids, verdicts and timings only: no code, stdin/stdout, hidden data, tokens | code review of all `log.*` calls in the worker/API execution modules |
| Errors | body-parser "too large" now returns 413 instead of a generic 500 (gap found by a new test) | `execution.test.ts` |

### Known limitations
- Real Judge0 execution, the Docker run and the cgroup setup are unverified in the development environment (see MODULE_4_REPORT.md).
- The memory-limit verdict uses a heuristic (Judge0 1.13 has no MLE status).
- Student-group assignment isn't available (no group model yet).
- Rate limits use the in-memory store (per instance).
- Publishing with acknowledged pending validation is a deliberate Module 3 policy; it switches off automatically when an execution engine is registered.
