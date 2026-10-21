# HfxStart Backend

FastAPI backend for HfxStart. Built with async SQLAlchemy 2.0 (aiomysql), Alembic and MySQL 8.
The React student app and admin console (`../frontend`) consume this API via OpenAPI.

All commands below run from this `backend/` directory.

## Prerequisites

- Python 3.11+
- MySQL 8: the `db` service from the root `docker-compose.yml`, or the course DEVINT database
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
repo root or here; Compose finds the root `docker-compose.yml`).

## Auth endpoints (#6 sign-up)

| Endpoint | Body | Success | Errors |
|---|---|---|---|
| `POST /api/v1/auth/signup` | `{email, password, confirmPassword}` | 201 `{id, email, is_verified: false, access_token, token_type}`; sets `access_token` and `refresh_token` HttpOnly cookies; emails a verification link | 409 "That email can't be used", 422 field errors |
| `POST /api/v1/auth/resend-verification` | none; signed in via `Authorization: Bearer` or the cookie | 202; older links stop working | 401, 409 already verified, 429 + `Retry-After` within 60 s of the last email |
| `POST /api/v1/auth/verify-email` | `{token}` | 200 `{id, email, is_verified: true}` | 400 "This link is invalid or expired" |

Verification links go to `FRONTEND_URL/verify-email?token=...`, are single use and last 24 hours.
Only the SHA-256 of a token and the Argon2id hash of a password are stored. Emails are sent after
the response; without `SMTP_HOST` they are skipped with a warning (use Mailpit locally, see
`.env.example`). Set `SECRET_KEY` in any environment other than `local`/`test`.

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
