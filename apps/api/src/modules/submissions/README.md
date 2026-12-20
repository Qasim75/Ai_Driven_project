# submissions module (Module 4)

- `student-execution.routes.ts`: Run code, graded submissions, history, per-case results, test attempts (start/resume/finish), activity. Mounted under `/student`.
- `teacher-results.routes.ts`: test results, submission lists and details for the test/problem owner or an admin. Mounted under `/teacher`.
- `access.ts`: decides whether a student may run/submit for a problem (practice vs test, assignment, attempt, deadline, languages).
- `serializers.ts`: student allowlists; hidden-case results expose only ordinal, verdict, time and memory.

Execution itself happens in `apps/worker` via the `execution` queue. See docs/EXECUTION_ENGINE_DOCUMENTATION.md.
