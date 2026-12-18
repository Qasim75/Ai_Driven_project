# Role-based access control

Authorization is enforced **on the server** for every protected route. Frontend guards only choose which screen to show.

## Middleware (`apps/api/src/middleware/auth.ts`)
| Middleware | Checks |
|---|---|
| `requireAuth` | Authentication + session validation + account status: cookie present → session exists → not revoked → not expired → user `isActive` → user not deleted. Fails with 401. |
| `requireRole(...roles)` | `req.auth.role` is one of the allowed roles, else 403. |
| `authorize(...roles)` | `[requireAuth, requireRole(...)]` for router-level use. |
| `csrfGuard` | State-changing requests need the `X-VN-CSRF: 1` header and an allowed Origin (see SECURITY_IMPLEMENTATION.md). |

Because account status is checked on every request, deactivating a user cuts off their existing sessions immediately, even before the revocation step runs.

## Route map
| Area | Prefix | Roles |
|---|---|---|
| Public auth | `/api/v1/auth/*` (except `/me`, `/logout`) | anyone |
| Self-service account | `/api/v1/account` | any signed-in role |
| Student area | `/api/v1/student/*` | STUDENT |
| Teacher area | `/api/v1/teacher/*` | TEACHER |
| User management | `/api/v1/users/*` | ADMIN |
| Platform admin | `/api/v1/admin/*` | ADMIN |

## Extra rules inside user management
- Admins can create, edit, deactivate and delete **students and teachers** only.
- Admin accounts are view-only in user management; no admin can act on their own account there.
- Roles can only be set to STUDENT or TEACHER. ADMIN is never assignable through the API.
- A role change revokes the user's sessions so the new permissions apply on the next login.
- Users can't change their own role, email or status: `PATCH /account` uses a strict schema and rejects unknown fields with 400.

## Verified behaviour (automated tests, `apps/api/tests/rbac.test.ts`)
| Case | Expected | Result |
|---|---|---|
| Unauthenticated → any protected endpoint | 401 | ✅ |
| Student → `/users`, `/users/stats`, `/admin/*`, `/users/import/template` | 403 | ✅ |
| Student → `/teacher/overview` | 403 | ✅ |
| Teacher → admin endpoints, `/student/overview` | 403 | ✅ |
| Admin → admin endpoints | 200 | ✅ |
| Deactivated user's live session | 401 on next request | ✅ |
| Deactivated user logs in | 403 `ACCOUNT_DISABLED` | ✅ |
| Student PATCHes own role | 400, role unchanged | ✅ |

## Frontend guards
`RequireRole` sends anonymous users to the matching login page (`/admin/login`, `/teacher/login` or `/login`) and signed-in users of another role to their own home. If the session check itself fails (server busy or unreachable), it shows a retry screen rather than treating the user as signed out.
