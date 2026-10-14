# HfxStart student web app

React 18 + Vite (JavaScript), mobile-first (works at 360 px wide).

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # Vitest + React Testing Library
npm run build
```

## Sign-up (#6)

- `/signup`: email, password, confirm password. Password needs 8+ characters with a letter and a
  number; confirm must match. An email that can't be used gets a generic message.
- `/check-email`: says where the verification link went. **Continue** goes to onboarding (verifying
  is optional); **Resend email** is disabled for 60 s after each tap (survives a reload).
- `/login`, `/auth/google`, `/onboarding` are placeholders for #5, #10 and #13.

## Backend

Until the FastAPI auth endpoints exist, the app uses an in-browser mock (`src/api/mockAuthApi.js`)
that follows the same contract as `src/api/httpAuthApi.js`:

| Endpoint | Success | Errors |
|---|---|---|
| `POST /api/v1/auth/signup` `{email, password}` | `201 {email}` (lowercased) | `409` email can't be used (generic), `422` invalid |
| `POST /api/v1/auth/resend-verification` `{email}` | `202` | `429` + `Retry-After` seconds during the 60 s cooldown |

The mock never stores passwords, and `existing@example.com` is pre-registered so you can try the
duplicate-email message. To call the real backend (proxied from `/api` to `localhost:8000`), set
`VITE_USE_MOCK_API=false` in `.env.local`.

Server-side rules the backend must enforce: lowercase email, bcrypt/Argon2 password hash, 24 h
single-use verification link, 60 s resend limit, no reminder emails until verified.
