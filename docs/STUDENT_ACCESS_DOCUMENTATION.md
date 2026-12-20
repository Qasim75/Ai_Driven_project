# Student access (Module 3)

UI: dashboard (`/student`): assigned and available tests, join by code; test page (`/student/tests/:id`); library (`/student/problems`); problem page (`/student/problems/:id`); workspace (`/student/workspace?problem=…`).
API: `/api/v1/student/*`, STUDENT role only.

## What a student can open
| Resource | Condition |
|---|---|
| Test (list + details) | Assigned (or joined by code), test PUBLISHED; ARCHIVED only if they joined |
| Test problem list | Joined **and** the test has opened (server time) |
| Problem details | Published **practice** problem, or a problem of a test they **joined** that has **opened** |
| Anything else | **404** "not found", the same as for nonexistent ids, so existence isn't revealed |

## Joining
- Assigned: `POST /student/tests/:id/join { password? }`. The test must be open now (`TEST_NOT_OPEN` / `TEST_CLOSED`); the password is verified against the Argon2id hash (`403 INVALID_TEST_PASSWORD`). Idempotent once joined.
- By code: `POST /student/tests/join-by-code { accessCode, password? }`. Unknown codes and codes with joining disabled get the **same** `404 INVALID_ACCESS_CODE` response, so codes can't be probed. Rate-limited (sensitive limiter, per IP).

## What a student receives (allowlist serializers)
Problem: id, title, slug, difficulty, tags, category, statement, input/output formats, constraints, explanation, marks, time and memory limits, **public** examples (input, expected output, description, number), starter code (code, function signature, instructions) for the languages allowed in that context, language list.
Test: title, description, teacher name, window, duration, allowed languages, submission limit, scoring and penalty rules, `requiresPassword`, window state, problem count, own assignment status.

Never included: hidden test cases (excluded **in the database query** with `isHidden: false`, not filtered afterwards), case weights and categories, reference solutions, teacher notes, readiness, access codes, password hashes, other students. Errors shown to students contain no problem or test data.

## Evidence
- `apps/api/tests/student-access.test.ts` (11): plants sentinel strings in hidden inputs/outputs, reference code and teacher notes, then calls **every** student endpoint, including manipulated queries (`?include=testCases&hidden=true`, `?isHidden=true`, `?testId=`), and asserts none of the sentinels appear. It also asserts the exact key set of the problem and example objects, 404s for draft/unassigned/not-yet-open/not-joined problems, password and time-window rules, generic invalid-code errors, and join rate limiting.
- E2E (`tests/e2e/module3.spec.ts`): records **every API response the student's browser receives**, plus the page HTML and direct requests to teacher endpoints (403), and asserts that no hidden input, hidden output, reference code or teacher note appears.
- The production JavaScript bundle and the API log were searched for the e2e sentinel strings: 0 matches.

## Workspace integration point (Module 4)
`/student/workspace?problem=<id>&testId=<id>&lang=PYTHON` loads the problem through the same student endpoint and fills Monaco (now bundled locally, no CDN) with the starter code per language. Module 4 enables Run (custom input) and Submit (graded) here, with polling, history and the attempt timer; see EXECUTION_ENGINE_DOCUMENTATION.md.
