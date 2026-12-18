# Database schema (Module 1)

Source of truth: `apps/api/prisma/schema.prisma`. Migration: `apps/api/prisma/migrations/20261218000000_init`.

| Table | Purpose | Key columns / constraints |
|---|---|---|
| `roles` | ADMIN, TEACHER, STUDENT | `name` enum, unique |
| `users` | Accounts | `email` unique (≤254), `passwordHash` (Argon2id), `roleId` FK → roles (RESTRICT), `isActive`, `emailVerifiedAt`, `lastLoginAt`; indexes on `roleId`, `createdAt` |
| `sessions` | Login sessions | `tokenHash` char(64) unique, `userId` FK (CASCADE), `expiresAt`, `revokedAt`; indexes on `userId`, `expiresAt` |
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
`Problem` (authorId → users), `TestCase` (problemId, isHidden), `Test` + `TestProblem` + `TestAssignment`, `Submission` (userId, problemId, language, status), `SubmissionResult` (per test case), `AiAssessment` (submissionId, scores, flags). Email verification / reset tokens get their own table in Module 2.
