# HfxStart Backend

FastAPI backend for HfxStart. Built with async SQLAlchemy 2.0 (aiomysql), Alembic and MariaDB 10.11 (the course server).
The React student app and admin console (`../frontend`) consume this API via OpenAPI.

All commands below run from this `backend/` directory.

## Prerequisites

- Python 3.11+
- MariaDB 10.11: the `db` service from the root `docker-compose.yml`, or the course DEVINT database
  (`db-5308.cs.dal.ca`, needs the Dal network or VPN; see the root README)

## Run locally

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env

# Start MySQL (or point DATABASE_URL in .env at the course DEVINT database)
docker compose up -d db

alembic upgrade head
uvicorn app.main:app --reload
```

- API health check: <http://localhost:8000/api/v1/health>
- Interactive docs: <http://localhost:8000/docs>
- OpenAPI schema (for frontend codegen): <http://localhost:8000/openapi.json>

To run the database, API and web app together in containers: `docker compose up --build` (from the
repo root or here; Compose finds the root `docker-compose.yml`). The app is on
<http://localhost:8080>; the API container migrates and loads the seed data on start
(`SEED_ON_START=true`), and verification emails land in Mailpit at <http://localhost:8025>.

Load the seed data by hand with `python -m app.seed` (idempotent; run after `alembic upgrade head`).

## Auth endpoints (#5 log in, #6 sign-up)

| Endpoint | Body | Success | Errors |
|---|---|---|---|
| `POST /api/v1/auth/signup` | `{email, password, confirmPassword}` | 201 `{id, email, is_verified: false, access_token, token_type}`; sets `access_token` and `refresh_token` HttpOnly browser-session cookies; emails a verification link | 409 "That email can't be used", 422 field errors |
| `POST /api/v1/auth/login` | `{email, password, remember_me}` (`rememberMe` also accepted) | 200, same body as sign-up; sets both cookies (30-day refresh cookie with `remember_me`, browser-session cookies without it) | 401 "Invalid email or password" for any bad credentials, 429 "Too many attempts, try again later" + `Retry-After` after 10 failures in 15 minutes |
| `POST /api/v1/auth/refresh` | none; uses the `refresh_token` cookie | 200, same body as log in; the refresh token is replaced and the old one stops working | 401 "Session expired, please log in again" (cookies cleared) |
| `POST /api/v1/auth/logout` | none | 204; revokes the refresh token and clears both cookies | |
| `GET /api/v1/auth/me` | none; signed in via `Authorization: Bearer` or the cookie | 200 `{id, email, is_verified}` | 401 |
| `POST /api/v1/auth/resend-verification` | none; signed in via `Authorization: Bearer` or the cookie | 202; older links stop working | 401, 409 already verified, 429 + `Retry-After` within 60 s of the last email |
| `POST /api/v1/auth/verify-email` | `{token}` | 200 `{id, email, is_verified: true}` | 400 "This link is invalid or expired" |
| `GET /api/v1/auth/google/start` | query `origin=login\|signup`, `remember_me` (#10; a page navigation, not fetch) | 302 to Google; sets a 10-minute `google_oauth` cookie (state, nonce, PKCE verifier) | 302 to `/<origin>?google_error=unavailable` when Google isn't configured, 422 bad `origin` |
| `GET /api/v1/auth/google/callback` | query `code`, `state` (sent by Google) | 302 to `/check-email` until the account is activated (a new Google account is emailed an activation link), then `/onboarding` (new account) or `/checklist`; sets the same cookies as log in | 302 to `/<origin>?google_error=cancelled\|unverified\|conflict\|failed` |

Access tokens are 15-minute JWTs. Refresh tokens are random, stored only as SHA-256 hashes in
`refresh_tokens`, and rotated on every refresh. Rotation never extends a session: a "Remember me"
session lasts at most 30 days from log in, and one without it at most 24 hours. Every log-in attempt
is recorded in `login_attempts`. Failures before the student's last successful log in don't count
toward the lockout. While locked out, even the correct password is refused.

Verification links go to `FRONTEND_URL/verify-email?token=...`, are single use and last 24 hours.
Until the link is opened, routes that take `VerifiedUser` (`app/api/deps.py`, e.g. onboarding)
answer 403 "Verify your email to continue"; sign-in, `/auth/me`, resend and log out still work.
Only the SHA-256 of a token and the Argon2id hash of a password are stored. Emails are sent after
the response; without `SMTP_HOST` they are skipped with a warning (use Mailpit locally, see
`.env.example`). Set `SECRET_KEY` in any environment other than `local`/`test`.

Continue with Google (#10) needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from a Google Cloud
OAuth client of type "Web application", with `{FRONTEND_URL}/api/v1/auth/google/callback` as an
Authorized redirect URI (e.g. `http://localhost:5173/api/v1/auth/google/callback` with Vite, or
`http://localhost:8080/api/v1/auth/google/callback` with Docker Compose, which reads the two
variables from the root `.env`, not `backend/.env`). Only a
Google-verified email is accepted. A new Google account is created verified with no password. An
existing account with the same email is linked; if that account was never verified, its password
and sessions are dropped, so nobody can pre-register someone else's email and keep access.

## Checks

These run in GitLab CI (`backend-lint`, `backend-test`) and must pass before merge:

```bash
ruff check .            # lint
ruff format --check .   # formatting (use `ruff format .` to fix)
pytest                  # tests
```

## Layout

```text
app/
  main.py        FastAPI app, CORS, router registration
  core/          settings, database session
  models/        SQLAlchemy models
  schemas/       Pydantic request/response schemas
  api/v1/        route handlers (thin; logic lives in services/)
  services/      business logic (checklist engine, dependency DAG, notifications)
  seed/          seed data and idempotent loaders
alembic/         database migrations
tests/           pytest suite
```
