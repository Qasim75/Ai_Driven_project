# Test case management (Module 3)

## Model
`test_cases`: `input`, `expectedOutput` (≤ 256,000 chars each), `description` (≤ 300), `isHidden`, `weight` (1–100), `order`, `category` (`BASIC`, `EDGE`, `BOUNDARY`, `LARGE`, `RANDOM`). At most 300 cases per problem.

- **Public** cases are shown to students as examples (input, expected output, description).
- **Hidden** cases are visible only to the problem's author and admins, and are used for grading (Module 4).
- Publication needs **≥ 2 public and ≥ 8 hidden** cases (readiness checklist).

## Manager features (Problem editor → Test cases)
Add, edit, delete (with confirmation), duplicate, toggle public/hidden, reorder (move up/down; saved with `PUT /teacher/problems/:id/test-cases/order`), weight and category per case, filter All/Public/Hidden, live counters against the minimums, bulk import with templates and preview. Cases can only change while the problem is a draft; any change resets reference validation to PENDING.

## Bulk import
`POST /api/v1/teacher/problems/:id/test-cases/import` with `{ format: "csv" | "json" | "zip", content, mode: "append" | "replace", dryRun }`.
- `dryRun: true` validates and returns a per-row preview; nothing is saved.
- `dryRun: false` saves **only if every row is valid**. Any error → `400 INVALID_IMPORT` with the failing rows, nothing saved. Malformed test cases are never accepted.
- `replace` deletes existing cases in the same transaction.
- Limits: file ≤ 5 MB (ZIP sent base64; request body limit 8 MB on this route), ≤ 300 cases, ZIP ≤ 700 files and ≤ 20 MB uncompressed. The ZIP limit is checked from headers before decompressing (zip-bomb protection). Rate-limited with the sensitive-operations limiter.
- Templates: `GET /api/v1/teacher/test-cases/templates/{csv|json|zip}`. Each template imports cleanly as-is (tested).

### CSV
Header row required. Columns (any order, case-insensitive): `visibility` (`public`/`hidden`), `input`, `expected_output`, optional `weight`, `description`, `category`. Multi-line values go in double quotes; `""` escapes a quote.
```csv
visibility,input,expected_output,weight,description,category
public,"1 2
3 4","3
7",1,two lines,BASIC
hidden,0 0,0,2,zeros,EDGE
```
Errors are reported as `Row N` (spreadsheet numbering, header = row 1).

### JSON
An array, or `{ "testCases": [...] }`. Keys: `visibility` or `isHidden`, `input`, `expectedOutput` (or `expected_output`), optional `weight`, `description`, `category`.
```json
{ "testCases": [
  { "visibility": "public", "input": "2 3", "expectedOutput": "5" },
  { "isHidden": true, "input": "0 0", "expectedOutput": "0", "weight": 2, "category": "EDGE" }
] }
```
Errors are reported as `Item N`.

### ZIP
```
public/01.in   public/01.out
public/02.in   public/02.out
hidden/big.in  hidden/big.out
meta.json      (optional)
```
- Pairs are matched by name inside `public/` or `hidden/`; one shared top-level folder is allowed (`two-sum/public/01.in`). `__MACOSX/` and dotfiles are ignored.
- `meta.json` (optional): `{ "hidden/big": { "weight": 3, "description": "max n", "category": "LARGE" } }`.
- Files must be UTF-8. Errors name the file: unmatched `.in`/`.out`, unexpected files, invalid metadata.

### Validation per row
Visibility must be public/hidden; input present; expected output non-empty; weight 1–100; category from the list; size limits. Each problem is listed per row in the preview.

## Tests
`apps/api/tests/test-cases.test.ts` (8): CRUD + duplicate + reorder, minimum counts via readiness, CSV multi-line import, row-specific errors and all-or-nothing rejection, JSON + replace mode, ZIP with meta/top folder/unmatched files/non-zip, template round-trip for all three formats, size limit and ownership. Web: import preview with row errors (`problem-studio.test.tsx`). E2E: CSV import through the UI.
