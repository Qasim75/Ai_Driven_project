# API documentation

Base path `/api/v1`. JSON bodies. Errors: `{ "error": { "code", "message", "details?" } }` where `details` is `[{ path, message }]` for validation errors.
All non-GET requests need header **`X-VN-CSRF: 1`**. Authenticated routes use the `vn_session` cookie.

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
`VALIDATION_ERROR`, `INVALID_JSON`, `BAD_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INVALID_TOKEN`, `EMAIL_NOT_VERIFIED`, `ACCOUNT_DISABLED`, `WRONG_PORTAL`, `ACCOUNT_LOCKED`, `RATE_LIMITED`, `INTERNAL_ERROR`.
