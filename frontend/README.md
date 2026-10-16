# HfxStart student web app

React 18 + Vite (JavaScript), mobile-first (works at 360 px wide).

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # Vitest + React Testing Library
npm run build
```

## Accounts (#5, #6)

- `/signup`: email, password, confirm password. Password needs 8+ characters with a letter and a
  number; confirm must match. Signing up also signs the student in.
- `/check-email`: says where the verification link went. **Continue** goes to onboarding (verifying
  is optional); **Resend email** is disabled for 60 s after each tap (survives a reload).
- `/login`: email, password, **Remember me** (logged in for 30 days; otherwise the session ends with
  the browser). Any bad credentials, and an already-registered email on sign-up, show the same
  "Invalid email or password". After 10 failures in 15 minutes: "Too many attempts, try again later."
- `/verify-email?token=…`: the link from the verification email (24 h, single use).
- Signed-in screens (`/checklist`, `/ask`, `/profile`, `/onboarding`) share a shell with the
  Emergency icon in the header, a "Please verify your email to use reminders." banner with **Resend email** until the email is
  verified (wireframe F), and the bottom navigation. **Log out** is at the bottom of the Profile menu (wireframe G). Signed-out visitors are
  sent to `/login` and brought back afterwards.
- `/auth/google`, `/forgot-password`, `/emergency` and the checklist/Ask/onboarding content are
  placeholders for #10, #7, #63, #17, #57 and #13.

## Backend

Until the FastAPI auth endpoints exist, the app uses an in-browser mock (`src/api/mockAuthApi.js`)
that follows the same contract as `src/api/httpAuthApi.js`. The session is an HttpOnly cookie set by
the backend (30-day refresh cookie with `remember_me`, browser-session cookie without it).

| Endpoint | Success | Errors |
|---|---|---|
| `POST /api/v1/auth/signup` `{email, password}` | `201 {email, is_verified}` (lowercased), signs in | `409` email can't be used (generic), `422` invalid |
| `POST /api/v1/auth/login` `{email, password, remember_me}` | `200 {email, is_verified}` | `401` generic, `429` + `Retry-After` after 10 failures in 15 min |
| `POST /api/v1/auth/logout` | `204`, clears the cookies | |
| `GET /api/v1/auth/me` | `200 {email, is_verified}` | `401` not signed in |
| `POST /api/v1/auth/verify-email` `{token}` | `200 {email, is_verified: true}` | `400` invalid, used or expired |
| `POST /api/v1/auth/resend-verification` `{email}` | `202` | `429` + `Retry-After` seconds during the 60 s cooldown |

The mock keeps only a salted PBKDF2 hash of each password, never the password itself.
`existing@example.com` / `abcd1234` is pre-registered (verified) so you can try log in and the
duplicate-email message. The mock prints the verification link to the browser console; open it to
verify. To call the real backend (proxied from `/api` to `localhost:8000`), set
`VITE_USE_MOCK_API=false` in `.env.local`.

Server-side rules the backend must enforce: lowercase email, Argon2id/bcrypt password hash, generic
401 for any bad credentials, 15-minute lockout after 10 failures in 15 minutes, 24 h single-use
verification link, 60 s resend limit, no reminder emails until verified.
