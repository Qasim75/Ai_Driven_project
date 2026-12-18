# Authentication

Server-side sessions with an opaque, HttpOnly cookie (kept from Module 1). Passwords hashed with **Argon2id**. Single-use, expiring, hashed tokens for email verification, password reset and invitations.

## Who signs in where
| Role | How the account is created | Sign-in page | Portal value |
|---|---|---|---|
| Student | Public registration (`/register`) or admin invitation / CSV import | `/login` | `user` |
| Teacher | Admin invitation only (no public sign-up) | `/teacher/login` (also accepted at `/login`) | `teacher` |
| Admin | Seed script with env vars only | `/admin/login` | `admin` |

The API enforces portals: admins can only sign in with `portal: "admin"`, and the admin portal rejects non-admins (`WRONG_PORTAL`, shown only after a correct password).

## Flows
**Student registration**: name, email, password, confirm → user created as STUDENT, unverified, no session → verification email → link `/verify-email#token=…` → `POST /auth/verify-email` → sign in. Any `role` field in the request is ignored.

**Login**: `POST /auth/login {email, password, remember, portal}`. Order of checks: account exists → lockout → password → active → email verified → portal. Unknown email and wrong password return the same `401 "Invalid email or password"`, and the server does a dummy Argon2 verification for unknown emails so timing doesn't reveal them. Account state (disabled, unverified, wrong portal) is only revealed after a correct password.

**Remember me**: with `remember: true` the cookie gets an `Expires` (default 7 days, `SESSION_TTL_HOURS`); without it the cookie lasts for the browser session and the server session expires after 12 hours (`SESSION_SHORT_TTL_HOURS`).

**Lockout**: 5 wrong passwords (`LOCKOUT_THRESHOLD`) lock the account for 15 minutes (`LOCKOUT_MINUTES`); correct passwords are refused while locked (`429 ACCOUNT_LOCKED`). A successful login or an admin reactivation resets the counter. Separate per-IP rate limit: 20 auth requests / 15 min.

**Teacher (and invited student) onboarding**: admin creates the user → user row has no password → invitation email `/invite#token=…` → page shows name/email/role (`POST /auth/invitations/inspect`) → user sets password (`POST /auth/invitations/accept`) → email marked verified (the link proves the inbox) → sign in.

**Forgot / reset password**: `POST /auth/forgot-password` always returns the same message. If the account exists and is usable, a 30-minute reset token is emailed. `POST /auth/reset-password {token, password, confirmPassword}` checks the token, applies the password policy for the account's role *before* consuming the token (so a weak password doesn't burn the link), updates the hash, clears lockout, and **revokes all sessions**.

**Change password** (signed in): requires the current password; revokes every *other* session, keeps the current one.

**Logout**: revokes the server session and clears the cookie.

## Tokens
- 32 random bytes (`crypto.randomBytes`), base64url.
- Only `sha256(token)` is stored (`auth_tokens.tokenHash`).
- Expiry: verification 24 h, reset 30 min, invitation 72 h (env-configurable).
- Single use: consumed with a conditional `UPDATE … WHERE usedAt IS NULL AND expiresAt > now()`; two concurrent uses can't both succeed.
- Issuing a new token of the same type invalidates older unused ones.
- Links carry the token in the **URL fragment** (`#token=`). Browsers never send fragments to servers, so tokens don't land in nginx or proxy logs; the page then removes the fragment from the address bar and history. Invitation lookup is a POST so the token is never in an API URL.

## Password policy
| Who | Rule |
|---|---|
| Students, teachers | 8–128 chars, at least one letter and one number |
| Admins | 12–128 chars, upper, lower, number, symbol |
Rules live in `packages/shared` and are used by both the forms and the API.

## Email delivery
`lib/mailer.ts` sends through SMTP (Mailpit in development). Delivery is fire-and-forget: the HTTP response never waits for SMTP, and failures are logged with the recipient masked (`a***@domain`) and without the message body. Tests replace the transport with an in-memory one. The seam is ready for a BullMQ `email` queue.

## Initial admin
`npm run db:seed` (or `node dist/scripts/seed.js` in the container) creates roles, settings and, if `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` are set, the first admin. No default password exists; a password that fails the admin policy aborts the seed. An existing admin's password is never overwritten.
