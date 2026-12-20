# Database schema

Source of truth: `apps/api/prisma/schema.prisma`. Migrations: `20261218000000_init` (Module 1), `20261218100000_module2_auth` (Module 2), `20261220000000_module3_problems_tests` (Module 3).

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

## Module 3 tables (migration `20261220000000_module3_problems_tests`, additive only)
| Table | Purpose | Key columns / constraints |
|---|---|---|
| `problems` | Coding problems | `slug` unique; `title`, `statement`, `inputFormat`, `outputFormat`, `constraints`, `explanation`, `category`, `difficulty` enum, `tags` text[] (GIN index), `marks`, `scoringMode` (PARTIAL/ALL_OR_NOTHING), `timeLimitMs`, `memoryLimitMb`, `maxOutputKb`, `stopOnFirstFailure`, `enabledLanguages` Language[], `teacherNotes`, `status` (DRAFT/PUBLISHED/ARCHIVED), `isShared`, `practiceEnabled`, `publishedWithPendingValidation`; `authorId` → users **RESTRICT**; `sourceProblemId` → problems SET NULL; indexes on author, status, difficulty, updatedAt |
| `test_cases` | Public and hidden cases | `problemId` → problems CASCADE; `input`, `expectedOutput`, `description`, `isHidden`, `weight`, `order`, `category` enum; index (`problemId`,`isHidden`,`order`) |
| `problem_starter_codes` | Starter code per language | unique (`problemId`,`language`); `sourceCode`, `functionSignature`, `instructions`; CASCADE with problem |
| `reference_solutions` | Teacher reference code | unique (`problemId`,`language`); `validationStatus` (PENDING/PASSED/FAILED, default PENDING), `validationMessage`, `validatedAt`; `createdById` → users **RESTRICT** |
| `tests` | Timed tests | `startsAt`, `endsAt`, `durationMinutes`, `allowedLanguages`, `maxSubmissionsPerProblem` (null = unlimited), `scoringMode`, `submissionPolicy` (BEST/LAST), `wrongAttemptPenalty`, `accessCode` unique, `allowCodeJoin`, `passwordHash` (Argon2id), `status`; `createdById` → users **RESTRICT**; `sourceTestId` SET NULL; indexes on creator, status, startsAt |
| `test_problems` | Problems in a test | unique (`testId`,`problemId`); `order`, `marks`; `testId` CASCADE, `problemId` → problems **RESTRICT** |
| `test_assignments` | Student ↔ test | unique (`testId`,`studentId`); `status` (ASSIGNED/JOINED), `source` (TEACHER/ACCESS_CODE), `assignedAt`, `joinedAt`; `testId` → tests **RESTRICT**, `studentId` → users **RESTRICT**, `assignedById` SET NULL |

Cascade choices: a problem's own children (cases, starter code, references) go with it, but a problem used in a test can't be deleted (`test_problems` RESTRICT), assignments block test deletion, and every link to `users` from academic data is RESTRICT, matching the Module 2 soft-delete rule. "Test participant" state lives in `test_assignments` (`status = JOINED`, `joinedAt`); Module 4 adds attempts/submissions referencing it.

## Planned expansion
`Submission` (userId, problemId, language, status), `SubmissionResult` (per test case), `AiAssessment` (submissionId, scores, flags). 

## Module 2 changes (migration `20261218100000_module2_auth`)
- New enum `AuthTokenType` and table `auth_tokens`.
- `users`: `passwordHash` nullable; new `bio`, `failedLoginCount`, `lockedUntil`, `deletedAt`, `createdById`; indexes on `isActive`, `deletedAt`.
- `sessions`: new `persistent`.
No existing data is dropped; the migration only adds columns or relaxes `NOT NULL`.

## Retention rule for future modules
Users are never hard-deleted (see USER_MANAGEMENT_DOCUMENTATION.md). New academic tables (submissions, results, assessments) should reference `users.id` with `onDelete: Restrict` so a mistaken hard delete fails instead of cascading.
