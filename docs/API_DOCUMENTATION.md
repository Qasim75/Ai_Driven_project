# API documentation

Base path `/api/v1`. JSON bodies. Errors: `{ "error": { "code", "message", "details?" } }` where `details` is `[{ path, message }]` for validation errors.
All non-GET requests need header **`X-VN-CSRF: 1`**. Body limits: 100 kB by default, 2 MB under `/teacher/*`, 8 MB for test-case import. Authenticated routes use the `vn_session` cookie.

## Health
| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/health` | – | 200/503 `{status, uptimeSeconds, services:{database, redis}}` |

## Auth (`/auth`) — rate-limited per IP
| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/register` | `{name, email, password, confirmPassword}` | 201 `{message, email}`; 409 taken; 403 registration disabled |
| POST | `/login` | `{email, password, remember?, portal?: user\|teacher\|admin}` | 200 `{user}` + cookie; 401 invalid; 403 `ACCOUNT_DISABLED` / `EMAIL_NOT_VERIFIED` / `WRONG_PORTAL`; 429 `ACCOUNT_LOCKED` / `RATE_LIMITED` |
| POST | `/logout` | – (session) | 204 |
| GET | `/me` | – (session) | `{user}` or 401 |
| GET | `/session` | – | `{user}` or `{user:null}` |
| POST | `/verify-email` | `{token}` | 200 `{message, email}`; 400 `INVALID_TOKEN` |
| POST | `/resend-verification` | `{email}` | 200 generic message |
| POST | `/forgot-password` | `{email}` | 200 generic message |
| POST | `/reset-password` | `{token, password, confirmPassword}` | 200; 400 `INVALID_TOKEN` or policy errors |
| POST | `/invitations/inspect` | `{token}` | `{invitation:{name, email, role}}`; 400 |
| POST | `/invitations/accept` | `{token, password, confirmPassword}` | 200 `{message, role}`; 400 |

## Account (`/account`) — any signed-in user
| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/` | – | `{account, activeSessions}` |
| PATCH | `/` | `{name?, bio?}` (strict) | `{account}` |
| POST | `/password` | `{currentPassword, newPassword, confirmPassword}` | `{message, otherSessionsRevoked}` |
| POST | `/sessions/revoke-others` | – | `{revoked}` |

## Role areas
| Method | Path | Role | Response |
|---|---|---|---|
| GET | `/student/overview` | STUDENT | `{activity:[{id, action, createdAt}]}` |
| GET | `/teacher/overview` | TEACHER | `{activeStudents}` |

## Problems (`/teacher/problems`): TEACHER, ADMIN (owner or admin for writes)
| Method | Path | Body / query | Response |
|---|---|---|---|
| GET | `/stats` | – | `{stats:{mine, published, draft, archived, questionBank}, recent}` |
| GET | `/tags` | – | `{tags}` (own + bank) |
| GET | `/` | `scope=mine\|bank, q, difficulty, status, tag, sort=createdAt\|updatedAt\|title, order, page, pageSize≤100` | `{items, total, page, pageSize}` |
| POST | `/` | `{title, …optional fields}` | 201 `{problem}` (draft, unique slug) |
| GET | `/:id` | – | owner/admin: `{problem (full), readiness}`; bank viewer: `{problem (readOnly view)}`; else 404 |
| PATCH | `/:id` | any problem field (strict) | `{problem}`; 409 `PROBLEM_LOCKED` for content of non-drafts; 409 slug taken |
| DELETE | `/:id` | – | 204; 409 `PROBLEM_PUBLISHED` / `PROBLEM_IN_USE` |
| POST | `/:id/duplicate` | – | 201 `{problem}` |
| GET | `/:id/readiness` | – | `{readiness}` |
| POST | `/:id/publish` | `{acknowledgePendingValidation?}` | `{problem, pendingValidation}`; 400 `NOT_READY` / `VALIDATION_REQUIRED`; 409 `VALIDATION_PENDING_ACK` |
| POST | `/:id/archive` | – | `{problem}` |
| POST | `/:id/revert-to-draft` | – | `{problem}`; 409 `PROBLEM_IN_USE` |
| GET | `/:id/test-cases` | – | `{items}` (public and hidden) |
| POST | `/:id/test-cases` | `{input, expectedOutput, isHidden, weight?, description?, category?}` | 201 `{testCase}` |
| PUT | `/:id/test-cases/order` | `{ids}` (every id once) | `{ok}` |
| POST | `/:id/test-cases/import` | `{format: csv\|json\|zip, content, mode: append\|replace, dryRun}` | `{summary, rows, imported}`; 400 `INVALID_IMPORT` (nothing saved). Rate-limited, 8 MB body |
| GET | `/:id/starter-code` | – | `{items, enabledLanguages}` |
| PUT | `/:id/starter-code` | `{entries:[{language, sourceCode, functionSignature?, instructions?}]}` (replaces the set) | `{items}` |
| GET | `/:id/reference-solutions` | – | `{items}` |
| POST | `/:id/reference-solutions` | `{language, sourceCode}` | 201 `{referenceSolution}`; 409 if language exists |
| POST | `/:id/reference-solutions/validate` | – | 200 with results when an engine exists; **202** `{engineAvailable:false}` in Module 3 (no result produced). Rate-limited |

## Test cases and reference solutions by id: TEACHER, ADMIN
| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/teacher/test-cases/templates/:format` | csv, json, zip | file download |
| PATCH | `/teacher/test-cases/:id` | any case field | `{testCase}` |
| DELETE | `/teacher/test-cases/:id` | – | 204 |
| POST | `/teacher/test-cases/:id/duplicate` | – | 201 `{testCase}` |
| PATCH | `/teacher/reference-solutions/:id` | `{language?, sourceCode?}` | `{referenceSolution}` (validation reset) |
| DELETE | `/teacher/reference-solutions/:id` | – | 204 |

## Tests (`/teacher/tests`): TEACHER, ADMIN (creator or admin)
| Method | Path | Body / query | Response |
|---|---|---|---|
| GET | `/` | `q, status, page, pageSize` | `{items, total, serverTime}` |
| POST | `/` | `{title, startsAt, endsAt, durationMinutes, …, accessPassword?, problems?}` | 201 `{test}` |
| GET | `/:id` | – | `{test, serverTime}` |
| PATCH | `/:id` | settings (strict); `accessPassword: string\|null` | `{test}`; 409 `TEST_LOCKED` |
| PUT | `/:id/problems` | `{problems:[{problemId, marks}]}` | `{test}` |
| POST | `/:id/duplicate` | – | 201 `{test}` |
| POST | `/:id/publish` | – | `{test}`; 400 `NOT_READY` with issues |
| POST | `/:id/archive` | – | `{test}` |
| POST | `/:id/access-code` | – | `{test}` (new code) |
| GET | `/:id/assignments` | – | `{items}` |
| POST | `/:id/assignments` | `{studentIds}` | 201 `{assigned, alreadyAssigned, invalid}`; 409 `ALREADY_ASSIGNED` |
| DELETE | `/:id/assignments/:studentId` | – | 204; 409 `TEST_STARTED` / `ALREADY_JOINED` |
| GET | `/teacher/students` | `q, page, pageSize` | `{items:[{id, name, email}]}` |

## Student (`/student`): STUDENT
| Method | Path | Body / query | Response |
|---|---|---|---|
| GET | `/tests` | – | `{items, serverTime}` |
| GET | `/tests/:id` | – | `{test, problems (joined + opened only), serverTime}`; 404 if not assigned |
| POST | `/tests/:id/join` | `{password?}` | `{testId}`; 409 `TEST_NOT_OPEN` / `TEST_CLOSED`; 403 `INVALID_TEST_PASSWORD`. Rate-limited |
| POST | `/tests/join-by-code` | `{accessCode, password?}` | 201 `{testId}`; 404 `INVALID_ACCESS_CODE`. Rate-limited |
| GET | `/problems` | – | `{items}` (practice + joined opened tests) |
| GET | `/problems/:id` | `testId?` | `{problem}` (student serializer); 404 if not authorized |

## User management (`/users`) — ADMIN
| Method | Path | Body / query | Response |
|---|---|---|---|
| GET | `/stats` | – | `{stats:{students, teachers, admins, active, inactive, pendingInvitations}}` |
| GET | `/` | `page, pageSize≤100, role, status (active\|inactive\|pending), q, sort (createdAt\|name\|email\|lastLoginAt), order` | `{items, total, page, pageSize}` |
| GET | `/export.csv` | same filters | CSV download |
| GET | `/:id` | – | `{user (+activeSessions), history}` |
| POST | `/` | `{name, email, role: STUDENT\|TEACHER}` | 201 `{user}`; 409 |
| PATCH | `/:id` | `{name?, bio?, role?}` | `{user}`; 400 self; 403 admin target |
| PATCH | `/:id/status` | `{isActive}` | `{user}` |
| POST | `/:id/invitation` | – | `{message}`; 400 if already accepted |
| DELETE | `/:id` | `{confirmEmail}` | 204; 400 if email doesn't match |
| GET | `/import/template` | – | CSV |
| POST | `/import/preview` | `{csv}` (≤ 2 MB) | `{rows, summary}` |
| POST | `/import/commit` | `{rows:[{row, name, email}]}` | `{rows, summary}` |

## Platform admin (`/admin`) — ADMIN
| Method | Path | Response |
|---|---|---|
| GET | `/overview` | `{users, activeSessions, recentAudit}` |
| GET | `/settings` | `{items}` |
| PATCH | `/settings/:key` | `{setting}` |

## Error codes
`VALIDATION_ERROR`, `INVALID_JSON`, `BAD_REQUEST`, `PROBLEM_LOCKED`, `PROBLEM_PUBLISHED`, `PROBLEM_IN_USE`, `NOT_READY`, `VALIDATION_REQUIRED`, `VALIDATION_PENDING_ACK`, `INVALID_IMPORT`, `INVALID_PROBLEMS`, `TEST_LOCKED`, `TEST_STARTED`, `ALREADY_ASSIGNED`, `ALREADY_JOINED`, `TEST_NOT_OPEN`, `TEST_CLOSED`, `INVALID_TEST_PASSWORD`, `INVALID_ACCESS_CODE`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INVALID_TOKEN`, `EMAIL_NOT_VERIFIED`, `ACCOUNT_DISABLED`, `WRONG_PORTAL`, `ACCOUNT_LOCKED`, `RATE_LIMITED`, `INTERNAL_ERROR`.
