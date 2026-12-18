# Database schema

Source of truth: `apps/api/prisma/schema.prisma`. Migrations: `20261218000000_init` (Module 1), `20261218100000_module2_auth` (Module 2).

| Table | Purpose | Key columns / constraints |
|---|---|---|
| `auth_tokens` | Email verification, password reset, invitation tokens (Module 2) | `tokenHash` char(64) unique (SHA-256 only), `type` enum, `userId` FK (CASCADE), `expiresAt`, `usedAt`; indexes on (`userId`,`type`), `expiresAt` |
| `roles` | ADMIN, TEACHER, STUDENT | `name` enum, unique |
| `users` | Accounts | `email` unique (≤254), `passwordHash` (Argon2id, **nullable** until an invitation is accepted), `bio`, `failedLoginCount`, `lockedUntil`, `deletedAt` (soft delete), `createdById` (self FK, SET NULL), `roleId` FK → roles (RESTRICT), `isActive`, `emailVerifiedAt`, `lastLoginAt`; indexes on `roleId`, `createdAt` |
| `sessions` | Login sessions | `tokenHash` char(64) unique, `persistent` (remember me), `userId` FK (CASCADE), `expiresAt`, `revokedAt`; indexes on `userId`, `expiresAt` |
| `audit_logs` | Security / admin events | `actorId` FK (SET NULL), `action`, `entity`, `entityId`, `metadata` JSONB; indexes on `actorId`, `action`, `createdAt` |
| `platform_settings` | Key/value config | `key` PK, `value` JSONB, `updatedById` FK (SET NULL) |

```
roles 1───* users 1───* sessions
              │ 1───* audit_logs (actor)
              └ 1───* platform_settings (updatedBy)
```

## Seeded data
Roles; settings `platform.name`, `registration.enabled` (true), `ai.enabled` (false), `execution.enabled` (false); one admin from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` if set.

## Planned expansion
`Problem` (authorId → users), `TestCase` (problemId, isHidden), `Test` + `TestProblem` + `TestAssignment`, `Submission` (userId, problemId, language, status), `SubmissionResult` (per test case), `AiAssessment` (submissionId, scores, flags). 

## Module 2 changes (migration `20261218100000_module2_auth`)
- New enum `AuthTokenType` and table `auth_tokens`.
- `users`: `passwordHash` nullable; new `bio`, `failedLoginCount`, `lockedUntil`, `deletedAt`, `createdById`; indexes on `isActive`, `deletedAt`.
- `sessions`: new `persistent`.
No existing data is dropped; the migration only adds columns or relaxes `NOT NULL`.

## Retention rule for future modules
Users are never hard-deleted (see USER_MANAGEMENT_DOCUMENTATION.md). New academic tables (submissions, results, assessments) should reference `users.id` with `onDelete: Restrict` so a mistaken hard delete fails instead of cascading.
