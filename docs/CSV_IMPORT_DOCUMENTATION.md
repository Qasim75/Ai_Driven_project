# Bulk student import (CSV)

## Workflow (`/admin/users/import`)
1. **Download template**: `GET /users/import/template` → `name,email` with two example rows.
2. **Upload**: drag-and-drop or pick a `.csv` (≤ 2 MB, ≤ 1,000 rows).
3. **Preview**: `POST /users/import/preview {csv}`. Nothing is written. Each row gets a status and row-specific errors, numbered as a spreadsheet shows them (header = row 1).
4. **Review**: filter to "Only problems".
5. **Confirm**: "Import N valid students" → `POST /users/import/commit {rows}`.
6. **Summary**: total rows, imported, failed, duplicates, invalid, plus the per-row table with reasons.

## Validation per row
| Status | Meaning |
|---|---|
| `valid` | Ready to import |
| `invalid` | Missing name, missing email, invalid email, name too short/long, or a name starting with `=`, `+`, `-` or `@` |
| `duplicate` | Same email as an earlier row in the file ("Duplicate of row 2 in this file") |
| `exists` | An account with that email already exists |

Header names are flexible (`name`/`full name`, `email`/`email address`, any case). Quotes, embedded commas, escaped quotes, CRLF and a UTF-8 BOM are handled by `lib/csv.ts`.

## Safety
- **Server re-validates on commit.** The preview is never trusted; a tampered request containing bad rows only imports the valid ones (covered by a test).
- **No passwords in files.** Imported students are created without a password and receive an invitation email to set one (72 h, single use).
- **Transactions.** All students and their invitation tokens are created in one transaction; emails go out after commit.
- **Formula injection.** Names starting with `= + - @` are rejected on import, and every CSV export prefixes such cells with `'` so Excel/Sheets show them as text (`lib/csv.ts → safeCell`).
- **Audit.** One `user.import` entry with the counts (no emails or names in the metadata).
- Body-size limit of 2 MB applies to the import routes only; everything else keeps the 100 kB limit.

## Example
```csv
name,email
Ayesha Khan,ayesha@uni.edu
Bilal Ahmed,not-an-email
,missing@uni.edu
Ayesha Again,AYESHA@uni.edu
```
→ row 2 valid, row 3 invalid (email), row 4 invalid (name missing), row 5 duplicate of row 2.

## Tests
`apps/api/tests/csv-import.test.ts` (7): parser, formula neutralising, template, preview statuses, commit with tampered rows + re-import, bad header, safe export. Web: `admin-import.test.tsx`. E2E: the CSV part of the admin Playwright flow.
