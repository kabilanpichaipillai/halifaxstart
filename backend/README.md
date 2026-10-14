# HfxStart Backend

FastAPI backend for HfxStart. Built with async SQLAlchemy 2.0, Alembic and PostgreSQL (pgvector).
The React student app and admin console (`../frontend`) consume this API via OpenAPI.

All commands below run from this `backend/` directory.

## Prerequisites

- Python 3.11+
- PostgreSQL 16 with `pgvector` (easiest via Docker, see below)

## Run locally

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env

# Start Postgres (or point DATABASE_URL in .env at your own instance)
docker compose up -d db

alembic upgrade head
uvicorn app.main:app --reload
```

- API health check: <http://localhost:8000/api/v1/health>
- Interactive docs: <http://localhost:8000/docs>
- OpenAPI schema (for frontend codegen): <http://localhost:8000/openapi.json>

To run the API and database together in containers: `docker compose up --build` (from the repo root
or here; Compose finds the root `docker-compose.yml`).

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
