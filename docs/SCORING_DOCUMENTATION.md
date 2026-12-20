# Scoring (Module 4)

All formulas live in `packages/execution/src/scoring.ts` (pure functions, unit-tested in `scoring.test.ts`) and are applied by the worker (`apps/worker/src/grading.ts`). Scores are rounded to 2 decimals. Time always comes from the **server** clock.

## 1. Raw score of one submission
`marks` = the problem's marks in the test (`TestProblem.marks`), or the problem's own marks in practice.

| Mode | Formula |
|---|---|
| `PARTIAL` | `marks × (sum of weights of passed cases) ÷ (sum of all weights)` |
| `ALL_OR_NOTHING` | `marks` if every case passed, else `0` |

The mode comes from the **test** (`Test.scoringMode`) for test submissions and from the **problem** (`Problem.scoringMode`) for practice. A compilation error scores 0.

Example: 2 public cases (weight 1) + 8 hidden (weight 2) → total weight 18. Passing only one public case with marks 50 → `50 × 1/18 = 2.78`.

## 2. Wrong-attempt penalty (tests only)
`penalised = max(0, raw − marks × penalty% × previousWrong)`

- `penalty%` = `Test.wrongAttemptPenalty` (0 = off).
- `previousWrong` = number of **earlier** graded submissions for the same problem in the same attempt that were **not accepted** (did not pass every case) and were **not compilation errors**.
- Compilation errors are not wrong attempts. Internal errors and cancellations are excluded entirely (they don't count, don't use the limit, don't add penalties).

Example: marks 50, penalty 10 %: wrong answer, then compilation error, then accepted → `50 − 50 × 10 % × 1 = 45`.

## 3. Counted score per problem
| Policy (`Test.submissionPolicy`) | Counted |
|---|---|
| `BEST` | the highest penalised score (earliest wins a tie) |
| `LAST` | the penalised score of the latest graded submission |

Stored in `test_problem_scores` (score, counted submission, number graded, wrong attempts). The attempt's total is the sum over problems.

Practice submissions are scored individually (raw score, no penalties, no aggregation).

## 4. Submission limits
`Test.maxSubmissionsPerProblem` (null = unlimited) counts the student's submissions for that problem in that attempt, excluding `INTERNAL_ERROR` and `CANCELLED`. The check runs inside a transaction that first locks the attempt row (`SELECT … FOR UPDATE`), so two simultaneous requests can't both take the last slot. Over the limit → `409 SUBMISSION_LIMIT`.

## 5. Attempts and timer
- `POST /student/tests/:id/attempt` starts the attempt once: `deadlineAt = min(startedAt + durationMinutes, test.endsAt)`. Calling it again (refresh, second tab) resumes with the same deadline.
- The frontend measures the offset between its clock and the server's `serverTime` once and counts down to `deadlineAt`; changing the device clock doesn't change the deadline.
- The submit endpoint re-checks `now < deadlineAt` inside the locked transaction using server time (`409 DEADLINE_PASSED`); a finished attempt (`POST …/attempt/finish`) or a closed test also rejects submissions. Submissions accepted before the deadline are graded even if grading finishes after it.

## 6. Race and duplicate safety
After each graded test submission the worker **recomputes the problem score from scratch** (all graded submissions, ordered by attempt number) inside the same transaction that stores the result, after locking the attempt row. Recomputing instead of incrementing means a re-delivered job, two submissions finishing at the same moment, or a retry can't double-count. Each submission's stored `score` and `penaltyPercent` are refreshed at the same time.

Verified by: `apps/api/tests/execution.test.ts` (partial 5.56 / 2.78, penalty 45, LAST, ALL_OR_NOTHING, limits, deadline) and `apps/worker/tests/processor.test.ts` (three submissions completing concurrently → consistent BEST score).
