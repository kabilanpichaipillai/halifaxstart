# HfxStart Backend

Backend API for **HfxStart**, a profile-driven onboarding checklist for new post-secondary students
arriving in Halifax, Nova Scotia (Dalhousie, Saint Mary's, MSVU, NSCC). A few onboarding questions
filter a library of Halifax-specific tasks (SIN, MSI health coverage, banking, transit pass, ...)
down to the ones that apply, in the right order, with real addresses and deadlines.

Built with FastAPI, async SQLAlchemy 2.0, Alembic and PostgreSQL (pgvector). The React student app
and admin console are separate clients that consume this API via OpenAPI.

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

To run the API and database together in containers: `docker compose up --build`.

## Checks

These run in GitLab CI on every merge request and must pass before merge:

```bash
ruff check .            # lint
ruff format --check .   # formatting (use `ruff format .` to fix)
pytest                  # tests
```

## Project layout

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

## Contributing

We use GitFlow. No direct pushes to `main` or `develop`; everything goes through a merge request
that passes the `lint` and `test` pipeline stages.

| Branch | From | Merges into |
|---|---|---|
| `feature/<issue-id>-<slug>` | `develop` | `develop` |
| `bugfix/<issue-id>-<slug>` | `develop` | `develop` |
| `release/<x.y.z>` | `develop` | `main` and `develop` |
| `hotfix/<x.y.z>` | `main` | `main` and `develop` |

- Releases and hotfixes bump `version` in `pyproject.toml` and are tagged `vX.Y.Z` on `main`.
- Commit messages follow Conventional Commits and reference the GitLab issue,
  e.g. `feat(#16): add task library model`.
