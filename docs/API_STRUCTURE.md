# API structure

Base path: `/api/v1`. JSON in and out. Errors: `{ "error": { "code", "message", "details?" } }`.

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | public | Postgres + Redis probe. 200 `ok` / 503 `degraded` |
| POST | `/auth/register` | public, rate-limited | `{name,email,password,role: STUDENT\|TEACHER}` → 201 `{user}` + session cookie |
| POST | `/auth/login` | public, rate-limited | `{email,password,portal?: "admin"}` → `{user}` + cookie |
| POST | `/auth/logout` | session | Revokes session, clears cookie → 204 |
| GET | `/auth/me` | session | Current user, 401 if not signed in |
| GET | `/auth/session` | public | `{user}` or `{user: null}`; used by the SPA on startup |
| GET | `/users?page&pageSize&role&q` | ADMIN | Paginated user list |
| PATCH | `/users/:id/status` | ADMIN | `{isActive}`; deactivation revokes all the user's sessions |
| GET | `/admin/overview` | ADMIN | User counts by role, active sessions, latest audit events |
| GET | `/admin/settings` | ADMIN | All platform settings |
| PATCH | `/admin/settings/:key` | ADMIN | `{value}` (string, number, boolean) |

Error codes: `VALIDATION_ERROR` (400), `INVALID_JSON` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `RATE_LIMITED` (429), `INTERNAL_ERROR` (500).

Cross-cutting: helmet headers, CORS allow-list with credentials, 100 kB JSON limit, global limiter (300 / 15 min) and auth limiter (20 / 15 min), pino request logs with cookies redacted, audit log for register/login/logout/user status/setting changes.
