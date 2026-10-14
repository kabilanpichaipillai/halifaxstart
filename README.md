# HfxStart

**HfxStart** is a profile-driven onboarding checklist for new post-secondary students arriving in
Halifax, Nova Scotia (Dalhousie, Saint Mary's, MSVU, NSCC). A few onboarding questions filter a
library of Halifax-specific tasks (SIN, MSI health coverage, banking, transit pass, ...) down to the
ones that apply, in the right order, with real addresses and deadlines.

## Repository layout

```text
backend/             FastAPI API, Alembic migrations, pytest suite  -> see backend/README.md
frontend/            React + Vite student web app                    -> see frontend/README.md
docker-compose.yml   Postgres 16 + pgvector and the API
.gitlab-ci.yml       backend-* and frontend-* jobs, each run only when its folder changes
```

## Quick start

```bash
docker compose up -d db                       # Postgres (needs Docker)

cd backend                                    # API on http://localhost:8000
pip install -e ".[dev]" && cp .env.example .env
alembic upgrade head && uvicorn app.main:app --reload

cd frontend                                   # web app on http://localhost:5173
npm ci && npm run dev
```

## Contributing

We use GitFlow. No direct pushes to `main` or `develop`; everything goes through a merge request
whose pipeline passes (lint and test jobs for whichever of `backend/` and `frontend/` changed).

| Branch | From | Merges into |
|---|---|---|
| `feature/issue-NN/<slug>` | `develop` | `develop` |
| `bugfix/issue-NN/<slug>` | `develop` | `develop` |
| `release/<x.y.z>` | `develop` | `main` and `develop` |
| `hotfix/<x.y.z>` | `main` | `main` and `develop` |

- Branch names are enforced by a push hook: the issue number is always two digits
  (`feature/issue-02/project-setup`, `bugfix/task-16/fix-offset`).
- Releases and hotfixes bump `version` in `backend/pyproject.toml` and are tagged `vX.Y.Z` on `main`.
- Commit messages follow Conventional Commits and reference the GitLab issue,
  e.g. `feat(#16): add task library model`.
