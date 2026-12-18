# User management (Admin)

Location: **Admin → Users** (`/admin/users`) and **Import students** (`/admin/users/import`).

## Overview strip
Live counts from `GET /users/stats`: students, teachers, active, inactive, pending invitations. Deleted accounts are excluded everywhere.

Status meanings:
| Status | Definition |
|---|---|
| `pending` | Invited; no password set yet |
| `active` | Has a password and `isActive = true` |
| `inactive` | Has a password and `isActive = false` |

## Listing
Role tabs (Everyone / Students / Teachers / Admins), status filter, search by name or email (debounced, case-insensitive), registration and last-login dates, pagination (15 per page), and **Export CSV** of the current filter (spreadsheet-safe, see CSV_IMPORT_DOCUMENTATION.md).

## Actions
| Action | UI | API | Effect |
|---|---|---|---|
| View | eye icon | `GET /users/:id` | Profile, status, active sessions, last 15 audit events |
| Create | **Create user** dialog | `POST /users` | Student or teacher created without a password; invitation email sent |
| Edit | pencil | `PATCH /users/:id` | Name, bio, role (student ↔ teacher). Role change ends sessions and is audited as `user.role_change` |
| Resend invite | envelope (pending users) | `POST /users/:id/invitation` | New link; old link stops working |
| Deactivate | power icon | `PATCH /users/:id/status {isActive:false}` | Blocks sign-in and revokes all sessions |
| Reactivate | power icon | `PATCH /users/:id/status {isActive:true}` | Restores access and clears any lockout |
| Delete | bin → type the email to confirm | `DELETE /users/:id {confirmEmail}` | Safe delete (below) |

## Safe deletion
Hard-deleting a user would cascade or orphan records, so deletion is an **anonymising soft delete** in one transaction:
1. All sessions revoked and all open tokens invalidated.
2. Name → "Deleted user", email → `deleted+<id>@users.invalid` (the real email becomes free to reuse), bio and password hash cleared.
3. `isActive = false`, `deletedAt` set.

The row and its id stay, so audit history (`audit_logs.actorId`) and future academic records (submissions, grades; Modules 3–4) keep valid foreign keys. Future relations to `User` should use `onDelete: Restrict`; the roadmap notes this.

## Audit events
`user.create`, `user.update`, `user.role_change`, `user.deactivate`, `user.reactivate`, `user.delete`, `user.invitation_resent`, `user.import`, `user.export`, each with the acting admin, target id, IP and time. No passwords or tokens are stored.

## Tests
`apps/api/tests/admin-users.test.ts` (9 tests): invite → accept → login, duplicate/admin creation refused, filters + pagination + stats, edit + role change, self/admin protection, deactivate/reactivate, safe delete, resend invite, user details. Plus the Playwright flow "admin invites a teacher…" in `tests/e2e`.
