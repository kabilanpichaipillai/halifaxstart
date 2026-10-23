# HfxStart

**HfxStart** is a profile-driven onboarding checklist for new post-secondary students arriving in
Halifax, Nova Scotia (Dalhousie, Saint Mary's, MSVU, NSCC). A few onboarding questions filter a
library of Halifax-specific tasks (SIN, MSI health coverage, banking, transit pass, ...) down to the
ones that apply, in the right order, with real addresses and deadlines.

## Repository layout

```text
backend/               FastAPI API, Alembic migrations, pytest suite  -> see backend/README.md
frontend/              React + Vite student web app                    -> see frontend/README.md
docker-compose.yml     local stack: MySQL 8.4 + API + web (nginx)
docker-compose.vm.yml  course VM: API + web, using the course MySQL server
.gitlab-ci.yml         backend-* and frontend-* jobs, each run only when its folder changes
```

## Run everything with Docker

```bash
docker compose up --build
```

- Web app: <http://localhost:8080> (nginx serves the React build and proxies `/api` to the API)
- API docs: <http://localhost:8000/docs>
- MySQL: `localhost:3306`, database/user/password `hfxstart`

Optional settings (ports, the course DEVINT database, real vs mock auth API) go in a root `.env`;
see `.env.example`. The web app uses the in-browser mock auth API until the backend auth endpoints
exist: set `VITE_USE_MOCK_API=false` and rebuild to call the real API.

## Run without Docker

```bash
cd backend                                    # API on http://localhost:8000
pip install -e ".[dev]" && cp .env.example .env   # point DATABASE_URL at a MySQL 8 database
alembic upgrade head && uvicorn app.main:app --reload

cd frontend                                   # web app on http://localhost:5173 (proxies /api)
npm ci && npm run dev
```

## Course infrastructure

Both need the Dal network (on campus or the Dal VPN). Passwords are shared privately by the team
and never committed.

| Resource | Host | Use |
|---|---|---|
| MySQL `CSCI5308_2_DEVINT` (user `CSCI5308_2_DEVINT_USER`) | `db-5308.cs.dal.ca:3306` | shared development / integration |
| MySQL `CSCI5308_2_TEST` (user `CSCI5308_2_TEST_USER`) | `db-5308.cs.dal.ca:3306` | automated and integration tests |
| MySQL `CSCI5308_2_PRODUCTION` (user `CSCI5308_2_PRODUCTION_USER`) | `db-5308.cs.dal.ca:3306` | the deployed app on the VM |
| VM (user `student`) | `csci5308-vm2.research.cs.dal.ca` | shared deployment |

Deploy on the VM (Docker and Docker Compose required there):

```bash
git clone https://git.cs.dal.ca/courses/2026-fall/csci-5308/group02.git && cd group02
git switch main                                # deploy tagged releases only
cp .env.example .env                           # set DATABASE_URL to the PRODUCTION database
docker compose -f docker-compose.vm.yml up -d --build
```

The app is then served on port 80 of the VM. The API container runs `alembic upgrade head` on
start, so migrations are applied on each deploy.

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

## Test-driven development

New behaviour is written test-first: the failing test is committed on its own (`test(#NN): ...`),
then the code that makes it pass (`feat(#NN): ...`). The commit hashes for each cycle are listed in
[docs/tdd.md](docs/tdd.md). Add your row when your MR merges.
