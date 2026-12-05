# HfxStart — AI Collaborator Context

> Shared context for AI coding assistants used by the team. It condenses the PRD
> (Edition 1 / Draft v2.0, 11 Oct 2026, Group 2 dev team for Group 6 client) and the Technical Spec v1.0
> (12 Oct 2026), which are not stored in the repo. Keep it in sync when the PRD/spec changes.

## 1. Product

**HfxStart** is a Halifax-specific, profile-driven onboarding checklist for new post-secondary
students (Dalhousie, Saint Mary's, MSVU, NSCC, Other). Five onboarding questions filter a library
of 15+ tasks (SIN, MSI health coverage, bank account, phone, transit pass, study permit, taxes...)
to the ones that apply, in dependency order, with real addresses, hours and deadlines.

- **Users:** students (primary), admins (keep content correct), organisation members (student
  unions / international offices invited by admins; badge only for now).
- **Why admin matters:** the top risk is wrong/outdated info. Every task/guide carries a source
  link and a last-verified date; admins edit content without a deploy; feedback flags bad content.
- **Out of scope (this edition):** calculator, student map, community chat, housing board, events,
  account deletion/data export, push/SMS (email only).

## 2. Stack & topology

- Python 3.11+, FastAPI (async), **MariaDB 10.11** on the course server (confirmed 19 Oct 2026;
  switched from PostgreSQL on 14 Oct 2026; local compose runs `mariadb:10.11` too), SQLAlchemy 2.0
  async (`aiomysql`, URL `mysql+aiomysql://...?charset=utf8mb4`), Alembic, Pydantic v2 +
  `pydantic-settings`, pytest + pytest-asyncio + httpx (+ `aiosqlite` for tests), ruff.
- Write SQL that works on both MariaDB 10.11 and MySQL 8. MariaDB's `JSON` is an alias for
  LONGTEXT with a validity check (no native JSON type or functional JSON indexes). There is no
  `pgvector`, so the assistant's embedding store (F5.3) is an open decision (see §10). Do not add
  Postgres-only features (ARRAY, JSONB operators, `RETURNING`).
- Monorepo: backend in `backend/`, React + Vite frontend in `frontend/`. Run backend commands
  from `backend/` and npm commands from `frontend/`.
- Backend packaging: PEP 621 `backend/pyproject.toml` (hatchling); install with `pip install -e ".[dev]"`
  from `backend/` (uv also works).
- Clients: React student web app (mobile-first, 360 px, offline Service Worker for
  Emergency page) and a separate web admin console. They consume our OpenAPI schema via codegen,
  so every route needs explicit request/response models. Screen-level detail is in §2a.
- Backend tiers: core API services; background scheduler/workers (reminders, digests); knowledge
  engine (embeddings + retrieval for the grounded assistant).

## 2a. Frontend clients (what our API serves)

The frontend lives in `frontend/` (built by the client-facing half of the team); the backend's response shapes follow from these
screens. Source: PRD Stage 0–9 tables, task-page anatomy, Q1/Q9/Q14/Q15/Q18; TechSpec §1.2, §2, §4, §6.

**Two clients (PRD Q1):**
- **Student web app**: responsive, mobile-first PWA. Must work at 360 px width with no sideways
  scrolling, including with the keyboard open on the Ask screen. The stories mention "app" and
  swiping, but it is a web app, not native.
- **Admin console**: a separate web app with its own sign-in page (Q4). `/admin/*` shows
  "Not allowed" to non-admins, and the API must return 403 for them too.
- Both origins must be listed in `settings.cors_origins` (default `http://localhost:5173`).
  Cookies and credentials are allowed.
- Wave 0 (#3, #11, #12) delivers design tokens (colours, type, spacing, breakpoints) and
  wireframes for client review.
- **API contract source:** the frontend codes against in-browser mocks (`frontend/src/api/mock*.js`,
  default; `VITE_USE_MOCK_API=false` switches to the real backend). The expected endpoints, bodies
  and status codes are written at the top of `frontend/src/api/http*Api.js` and in
  `frontend/README.md`. Backend routes must match those contracts (or change both sides in one MR).
  Onboarding has no `http*` file yet: its planned contract is in `frontend/README.md` (#13) and
  `frontend/src/api/mockOnboardingApi.js` (`getSchools`, `getOnboarding` →
  `{answers, current_step, completed}`, `saveOnboardingAnswers(answers, currentStep)`,
  `completeOnboarding`; 422 for bad values; `program: null` clears it).
- Onboarding steps are routed at `/onboarding/<school|program|arrival|country|international>` in a
  "focused" shell (no bottom nav). The arrival date must fall within 12 months either side of today
  (Halifax time). Home country uses ISO alpha-2 from `frontend/src/data/countries.json`.
- `GET /api/v1/emergency` also returns `home_country` and `consulate` (`country_code, country_name,
  office_name, city, address, phone, email?, official_url` or null), so the consulate is cached
  offline with the rest of the page. With no record the client links to the Government of Canada
  foreign-representatives directory, and it hides the section for `CA`.

**Student app shell:** bottom navigation **Checklist · Ask · Profile**. An **Emergency icon is
pinned in the global header on every screen** (Q18/N9), so the emergency page is always two taps
away.

**Student screens, and what each needs from the API:**

| Area | Screen behaviour | Backend implication |
|---|---|---|
| Sign-up (#6) | Email, password, confirm; "Continue with Google"; "Check your email" screen with Resend (60 s cooldown); persistent banner until verified | Generic response for an existing email; return the resend cooldown (429 + retry time) |
| Sign-in (#5) | "Remember me" checkbox; one generic error; "Too many attempts"; log out from the Profile menu; Forgot password | 401 generic; 429 on lockout; 30-day refresh vs session cookie |
| Onboarding (#13) | Five one-question screens with a progress bar; resumes mid-way; under 2 min; ends on the checklist; afterwards reachable only from Profile | Save partial answers per step; school list comes from the API, not hard-coded (N4) |
| Profile (#14, #15) | 7 items, 6 editable (display name, email read-only, school, program, arrival date, home country, international?); "Redo onboarding" pre-filled; links to Notifications, Emergency, Log out; optional address with autocomplete after 3 chars, clearable | Display name is optional and only set here (Q9); edits trigger recalculation; address is never echoed to anyone else |
| Checklist home (#17) | Greeting, progress bar, four collapsible groups (Do now / Do soon / Explore / Later); rows show due date, status, lock, est. time; red Overdue chip, orange ≤ 3 days; Hide completed; Add a task; footer hint to check school in Profile | One call returning grouped tasks with **computed** due date, deadline state (`ok/warning/overdue`), effective group (overdue → `do_now`), lock flag, progress counts (personal tasks count toward progress) |
| Task detail (#18; anatomy, Q14) | Header (title, short desc, coloured deadline, est. time) → status selector / Mark done / Undo → blocked banner "You need to finish first" with prerequisite links (only when locked) → full description, tickable documents, official links, source + last verified → Office block (Place name, address, hours, holiday closures) → "Start guided application" / "Prepare my visit" (only if a guide/place exists) → Was this helpful? (not on personal tasks) → Report a problem | Detail payload with prerequisites (id + title), place, guide availability, the student's document ticks and feedback. Status change on a locked task succeeds; the client shows a non-blocking confirm. A non-applicable task link must say so (not a bare 404 page) |
| Personal tasks (#21) | Title, optional due date, notes; private | Never exposed outside the owner |
| Guide player (#23, #24) | One step at a time (info/question/checklist/link_out); Back, Next, "Save and finish later"; resumes where left | Progress endpoint; server enforces branching (no-permit path cannot reach the apply step); never accept SIN input |
| Visit pack (#55) | Printable / Save-as-PDF page: documents (ticks shared with the task), address + map link, today's and tomorrow's hours, phone, typical wait, official link; directions open the phone's maps app (Q15) | One aggregate endpoint; hours resolved for today/tomorrow in Halifax time, with holidays applied |
| Ask (#57) | Four starter questions, message bubbles with **Source chips** that open the task/place, pinned input, New conversation, loading/error with Retry, conversation kept between visits, daily-limit message | Answers return structured source refs (type + id), never outside URLs; 429 when the limit is reached; conversation history persisted |
| Notifications (#62) | Settings page with three switches; next-step **in-app toast** listing unlocked tasks (#61) | Status-update response includes newly unlocked tasks (empty on undo) |
| Emergency (#63, #64) | Five sections of tap-to-dial (`tel:`) rows: 911, campus security (per school), mental-health crisis line, 811, non-emergency police; "Your consulate" row or Global Affairs Canada link | Service Worker caches the emergency and consulate routes **and their data** on first visit. Keep it to a small, cacheable GET payload |
| Feedback (#59, #48) | Thumbs up/down + optional 500-char comment at the bottom of each non-personal task; "Report a problem" link with reason + comment | Upsert semantics (one per student per task; a repeat report updates the first) |

**Admin console screens (A1–A11):** A1 task list (search; filter by school, category, active;
sort by last verified) and an editor for the **full** Task model (N6) with Save / "Save & Mark
Verified" / Deactivate, plus dependency loops named on save. A2 places editor (hours per day,
holidays, typical wait). A3 schools + organisations (7-day email invites, "Org" badge, Verified
toggle for admins only). A4 consulates. A5 report queue with Open/Resolved/Dismissed tabs and
Resolve / Dismiss / Hide item. A6 feedback ranking (worst % helpful first; fewer than 3 responses
listed separately; anonymous comments; "Open in editor"). A7 unanswered questions grouped with
count + last asked and "Mark addressed", plus today's questions, unanswered count and estimated
cost. A8 access/roles (TechSpec mentions MFA; PRD default is seeded single role, so treat MFA as
unconfirmed). A9 guide step editor. A10 emergency contacts with verified dates. A11 app settings
(e.g. daily question limit). Admin list endpoints need search, filter, sort and pagination.
Personal tasks never appear in them.
- GitLab: `https://git.cs.dal.ca/courses/2026-fall/csci-5308/group02.git`. CI (`.gitlab-ci.yml`)
  runs `backend-lint` (ruff check + format check) and `backend-test` (pytest) when `backend/`
  changes, and `frontend-install/lint/test/build` (npm) when `frontend/` changes.

## 3. Repository layout

```text
backend/
  app/
    main.py        create_app(): CORS + api_router
    core/          config.py (Settings, get_settings, tz), db.py (async engine, get_db)
    models/        SQLAlchemy models; base.py has Base with constraint naming convention
    schemas/       Pydantic schemas
    api/v1/        thin route handlers, mounted under /api/v1
    services/      business logic (checklist engine, DAG, deadlines, notifications)
    seed/          data/*.json + loader.py (idempotent upsert on natural key); `python -m app.seed`
  alembic/         async env.py, reads DATABASE_URL from settings
  tests/           conftest.py: `db` (fresh in-memory SQLite session per test, tables from
                   Base.metadata) and `client` (httpx AsyncClient with get_db overridden to `db`)
  pyproject.toml, alembic.ini, Dockerfile, .env.example
docs/erd.md      full ERD (mermaid, 4 sections = waves 1–4); source of truth for table/column names
frontend/        React + Vite student web app (npm; see frontend/README.md)
  src/api/         student clients: http*Api.js (real contract, all via request.js) + mock*Api.js (default);
                   index.js picks mock or real. src/pages, src/auth (session, guards and the sign-in UI:
                   GoogleButton, VerifyEmailBanner, the resend hooks), src/hooks, src/ask (the Ask screen's parts),
                   src/task (task UI: checklist rows/groups, status selector, place details, feedback, report,
                   Add a task, the task page's parts) and src/profile (Edit my answers' parts, ProfileAddress)
  src/components/  shared presentational parts only (fields, dialogs, layout); imports nothing of ours but
                   src/utils (#181). A part that needs the API, the session, a hook or checklist rules goes
                   in its feature folder (src/task, src/profile, src/auth), and AppLayout gets the verify
                   banner as a prop from App.jsx. Otherwise the folder-level unstable-dependency/cycle
                   smells come back
  src/utils/, src/data/  plain helpers (incl. phone.js, links.js) and static data (countries.json,
                   generalContacts.js); they import nothing of ours but utils
  src/admin-api/   admin clients, same pattern; admin screens import them from admin-api/index.js (#181)
  src/admin-pages/ admin screens and AdminLayout/AdminIcons. Admin code lives here, not in src/pages or
                   src/components, which keeps each folder under 30 modules (God component, #181)
  src/admin/       admin helpers and the parts admin pages share (ListParts, FormParts, useAdminForm; #179;
                   useAdminList, #180). Split long components inside their own file first: a new module
                   counts toward its folder, and src/pages is at 28 of 30 and src/api at 30 of 30
                   (God component; src/components 17; #179 split mockAuthApi/mockChecklistApi into
                   mockAuthStore, mockChecklistState and mockPersonalTasksApi).
                   Must not import src/components: src/admin-api imports src/admin, so that closes a folder cycle
  public/sw.js     Service Worker (production builds only) for the offline Emergency page
  nginx.conf, Dockerfile   production image: Vite build served by nginx, /api proxied to `api:8000`
  eslint.smells.config.js, .dependency-cruiser.cjs, .jscpd.json, scripts/smell-report.js
                   smell scan (#182): `npm run smells`; reports in docs/smells/frontend-*.csv
docker-compose.yml      local stack: db (mariadb:10.11) + mailpit + api + web; app http://localhost:8080,
                        API docs :8000/docs, caught emails :8025
docker-compose.vm.yml   course VM: api + web only, DATABASE_URL -> course MariaDB; port 80
.env.example            compose variables (DATABASE_URL, ports, VITE_USE_MOCK_API)
```

## 4. Git workflow (full GitFlow)

| Branch | Created from | Merges into | Purpose |
|---|---|---|---|
| `main` | — | — | Production / shared deployment. Every commit on it is a tagged release. No direct pushes. |
| `develop` | `main` (once) | — | Integration branch for the next release. No direct pushes; MRs only. |
| `feature/issue-NN/<slug>` | `develop` | `develop` | New work, e.g. `feature/issue-16/task-library`. |
| `bugfix/issue-NN/<slug>` | `develop` | `develop` | Non-urgent fix for something not yet released. |
| `release/<x.y.z>` | `develop` | `main` **and** `develop` | Stabilise a sprint/wave: bump version, fix bugs, docs only. No new features. |
| `hotfix/<x.y.z>` | `main` | `main` **and** `develop` (or the open `release/*`) | Urgent fix to what is deployed. |

**Server-enforced push rules (GitLab pre-receive hooks):**
- Branch names: `^(?:(?:feature|bugfix)\/(issue|task)-(0[1-9]|[1-9][0-9])\/.+|(?:release|hotfix)\/.+)$`
  → `feature/issue-02/project-setup`, `bugfix/task-16/fix-offset`. The issue number is always two
  digits (`02`, not `2`).
- Committer email must match `@dal.ca`. Set it per repo:
  `git config user.email "<netid>@dal.ca"`.
- Commit message subject: `^(feat|fix|docs|style|refactor|test|chore)(\(.+\))?: .{1,50}`.
  `ci:`, `build:` and `perf:` are rejected (use `chore:` for CI changes). Git's default
  `Merge branch ...` subject is rejected too, so give local merge commits a conforming subject,
  e.g. `chore(#02): merge develop into project-setup`. (Merge commits GitLab creates when an MR is
  merged are made server-side and are not subject to the hook.) A non-numeric scope such as
  `feat(email_login): ...` also passes.

**Release flow**
1. `git switch develop && git pull && git switch -c release/0.2.0`
2. Bump `version` in `backend/pyproject.toml`; only stabilisation fixes after this.
3. MR `release/0.2.0` → `main`; after merge, tag on `main`: `git tag -a v0.2.0 -m "Release 0.2.0"`
   and `git push origin v0.2.0`.
4. MR `release/0.2.0` → `develop` (or merge `main` back into `develop`) so fixes are not lost.
5. Delete the release branch.

**Hotfix flow**
1. `git switch main && git pull && git switch -c hotfix/0.2.1`
2. Fix + bump the patch version in `backend/pyproject.toml`.
3. MR → `main`, tag `v0.2.1`; then MR → `develop` (or into the current `release/*` if one is open).
4. Delete the hotfix branch.

**Rules**
- Versions follow SemVer; tags are `vX.Y.Z` on `main` only. The single version source is
  `backend/pyproject.toml` (`/api/v1/health` reports it).
- Merges into `main`/`develop` are via MR with merge commits (no squash of release/hotfix branches,
  so history matches between `main` and `develop`). Delete source branches after merge.
- Only `release/*` and `hotfix/*` may target `main`. Features/bugfixes always target `develop`.
- Every MR must pass the lint and test jobs for whichever of `backend/` and `frontend/` it touches and get one reviewer approval.
- Conventional Commits referencing the GitLab issue, limited to the types the push hook accepts:
  `feat(#16): add task library model`, `fix(#22): …`, `chore(release): 0.2.0`, `docs:`, `style:`,
  `refactor:`, `test:`, `chore:` (also for CI changes).
- Rebase your feature branch on `develop` before opening the MR if it has fallen behind; never
  rewrite history on `main`, `develop`, `release/*` or `hotfix/*`.
- Never commit `.env`, secrets, or the PRD/TechSpec documents.

## 4a. Local environment notes

- One dev machine is Windows (Git Bash + PowerShell); repo lives under OneDrive. `core.autocrlf` converts
  line endings, so expect LF→CRLF warnings; files are stored as LF in the repo.
- Python 3.14 locally (3.11 was removed on 18 Nov 2026); CI and Docker use 3.12. Keep code
  compatible with 3.11+ (ruff `target-version = py311`).
- Docker is not installed locally yet, so the compose files are untested on this machine. Without
  Docker, point `DATABASE_URL` in `backend/.env` at the course DEVINT database (needs Dal VPN).
- The API container runs `alembic upgrade head`, then `python -m app.seed` when
  `SEED_ON_START=true` (default in both compose files), then uvicorn. Seed upserts overwrite rows
  with the same natural key, so switch it off on the VM once admins edit content (A1–A10).
- Local compose sends auth emails to Mailpit (`SMTP_HOST=mailpit`, port 1025, no STARTTLS), so
  sign-up → verify can be demoed from the inbox at http://localhost:8025.
- `tzdata` is a dependency because Windows has no system tz database for `ZoneInfo("America/Halifax")`.
- Pre-commit check (from `backend/`): `ruff check . && ruff format --check . && pytest`;
  from `frontend/`: `npm run lint && npm test`. Before committing frontend code, also run
  `npm run smells` on the branch and on `develop` and compare (#182), as DPy for the backend.
- On this Windows machine the backend tools live in a git-ignored venv, `backend/.venv` (Python 3.14,
  `pip install -e ".[dev]"`): from `backend/` run `.venv/Scripts/python -m ruff ...` and
  `.venv/Scripts/python -m pytest`. The system Python has no backend packages.
- Git Bash on this machine exports the root `.env` (FRONTEND_URL, DATABASE_URL, SECRET_KEY,
  GOOGLE_*, SMTP_*, ENVIRONMENT) and `Settings` reads them, so a few auth/email/config tests fail
  locally while CI is green. Run pytest with them unset (`env -u FRONTEND_URL -u DATABASE_URL ...`).
- Node 24 / npm 11 are installed (`C:\Program Files
odejs`, on `PATH` in Git Bash; checked
  30 Nov 2026), matching CI's `node:24-alpine`. On the OneDrive checkout the full `npm test` can time out a few admin/onboarding page tests; those
  files pass when run alone, so treat CI as the real check.
- Alembic autogenerated migrations (`alembic/versions`) are excluded from ruff.

## 4b. Course infrastructure (VM and databases)

Reachable only from the Dal network (on campus or Dal VPN). **The shared password is never
committed**: not in code, `.env.example`, docs, CI files or commit messages. Locally it lives in
git-ignored `.env` files. In CI, use masked GitLab CI/CD variables. On the VM, put it in the
root `.env`.

| Env | MySQL database | MySQL user | Use |
|---|---|---|---|
| DEVINT | `CSCI5308_2_DEVINT` | `CSCI5308_2_DEVINT_USER` | shared dev / integration (`develop`) |
| TEST | `CSCI5308_2_TEST` | `CSCI5308_2_TEST_USER` | automated / integration tests (CI) |
| PRODUCTION | `CSCI5308_2_PRODUCTION` | `CSCI5308_2_PRODUCTION_USER` | the deployed app (`main` releases on the VM) |

- DB host `db-5308.cs.dal.ca:3306` (all three databases). URL form:
  `mysql+aiomysql://<user>:<password>@db-5308.cs.dal.ca:3306/<database>?charset=utf8mb4`.
- VM `csci5308-vm2.research.cs.dal.ca`, user `student`, same password as the DBs. Deploy with
  `docker compose -f docker-compose.vm.yml up -d --build` from a checkout of `main`. The API
  container runs `alembic upgrade head` on start.
- The DB server is MariaDB 10.11 (confirmed 19 Oct 2026). Unverified: whether Docker is installed
  on the VM, and whether its SSH port is reachable over the VPN (port 22 did
  not answer in a first check).
- AI assistants must not run queries or migrations against PRODUCTION (or TEST) without the
  user's explicit go-ahead. Use the local `db` container or DEVINT for development.

## 5. Stage / feature map (GitLab issue numbers)

| Stage | Features | Stories |
|---|---|---|
| 0 Foundations | F0.1 project setup, F0.2 design, F0.3 minutes, DB models + ERD | #2, #3, #11, #12, #65, #68, #126 |
| 1 Auth | F1.1 sign-up + verify, F1.2 sign-in/out, F1.3 reset, F1.4 Google | #4 (parent), #5, #6, #7, #9, #10 (#8 removed) |
| 2 Onboarding & profile | F2.1 quiz, F2.2 profile/redo, F2.3 optional address | #13 (UI branch used task-128), #14, #15 |
| 3 Checklist | F3.1 task library, F3.2 home, F3.3 task detail, F3.4 filtering, F3.5 dependencies, F3.6 status/personal tasks, F3.7 deadlines | #16–#22 |
| 4 Guides & visits | F4.1 guide engine, F4.2 SIN guide, F4.3 visit pack | #23, #24, #55 |
| 5 Assistant | F5.1 Ask tab, F5.2 answers/guardrails, F5.3 retrieval, F5.4 knowledge sync, F5.5 daily limit | #57, #47, #46, #45, #52 |
| 6 Notifications | F6.1 7/3/1-day reminders, F6.2 next-step, F6.3 weekly summary + settings | #60, #61, #62 |
| 7 Safety | F7.1 emergency page, F7.2 consulate row | #63 (frontend branch used #117), #64 (branch used #119) |
| 8 Trust | F8.1 was-this-helpful, F8.2 report a problem | #59, #48 |
| 9 Admin | A1 tasks (#58), A2 places (#56), A3 schools & orgs (#50), A4 consulates (#64), A5 report queue (#48), A6 feedback ranking (#49), A7 assistant monitor (#52); gaps with no story: A8 admin access/roles, A9 guide step editor, A10 emergency contacts, A11 app settings | |

**Build order (proposal):** Wave 0 foundations → Wave 1 auth, onboarding, full checklist with
seeded tasks/schools → Wave 2 Google, address, guides, visit pack, emergency/consulates (seeded) →
Wave 3 notifications, feedback/report capture, admin RBAC + A1–A4, A9–A11 → Wave 4 assistant
(F5.x) and A5–A7. Student features are built against **seed data first**; admin screens follow.

## 6. Data model (TechSpec §3, as refined in `docs/erd.md`)

**The team ERD (`docs/erd.md`, #126) supersedes the TechSpec where they differ.** Key differences:
- **Integer auto-increment ids everywhere** (not UUID).
- `users`: id, email (unique), password_hash? (null for Google-only), google_sub? (unique),
  email_verified_at? (API exposes `is_verified = email_verified_at is not null`), display_name?,
  is_admin (bool, no role enum yet), created_at. Display name lives on `users`, not the profile.
- Lockout is computed from a `login_attempts` table (email — no FK on purpose, ip, attempted_at,
  succeeded), not counters on the user.
- `email_tokens`: user_id, token_hash (SHA-256 hex, unique), purpose (`verify | reset`),
  expires_at, used_at — one table for verification and reset links.
- `refresh_tokens` (#5: hashed token, remember_me, expires_at, revoked_at): one row per signed-in
  browser, rotated on every refresh and revoked on log out (the ERD draft called it `refresh_sessions`).
- List columns become join tables: `task_schools`, `place_schools`. Document ticks are
  `user_document_ticks`. `student_task_states` and other per-student tables FK to `users`, not the profile.
- Extra tables: `emergency_contacts` (school_id null = all schools, category, name, phone,
  last_verified_at), `notification_settings` (3 switches + unsubscribe_token), `reminder_log`,
  `organisation_invites`, `app_settings` (key/value), `audit_log` (entity, action, JSON diff),
  `conversations`/`messages` (JSON sources), `assistant_daily_usage`, `knowledge_chunks` (JSON embedding).
- **Implemented (migrations on develop, 27 Nov 2026):** `users`, `email_tokens`,
  `login_attempts`, `refresh_tokens`; `schools`, `organisations`, `organisation_invites`,
  `organisation_members`; `student_profiles` (answers nullable, saved one screen at a time, plus
  `onboarding_step` / `onboarding_completed_at`); `places` (+ admin fields), `tasks`,
  `task_schools`, `task_dependencies`, `student_task_states`, `user_document_ticks`;
  `guided_applications`, `guide_steps`, `student_guide_progress`; `task_feedback`,
  `problem_reports`; `emergency_contacts` (+ `school_id`, audit columns), `consulates` (+ audit
  columns); `conversations`, `messages`, `assistant_daily_usage`, `assistant_unanswered_log`,
  `app_settings`; `notification_settings`, `reminder_log`, `weekly_summary_log`;
  `student_profiles.address_encrypted` (#15, Fernet with a key derived from `SECRET_KEY`; no
  lat/lng, so nothing about the address is stored in plain text). Not built yet: `audit_log`,
  `knowledge_chunks`.
- MariaDB/InnoDB will not drop an index that a foreign key needs, so a downgrade drops the table
  rather than `drop_index` first. `test_mysql_downgrade_never_drops_an_index_a_foreign_key_needs`
  enforces this (#152, !40 fixes the two old migrations that broke it).

TechSpec field list (for reference; names follow the ERD above when they disagree):

- **User:** id, email (lowercase, unique), password_hash, is_verified, role
  (`student | admin | org_member`), failed_login_attempts, lockout_until, timestamps.
- **StudentProfile:** user_id, display_name?, school_id, program?, arrival_date, home_country
  (ISO-3166 alpha-2), is_international, address? (**encrypted at rest**), address_lat/lng?.
- **Task (21 attrs):** id, slug (unique natural key), title, short_description, full_description,
  category (settling_in, legal_immigration, finance, health, ...), priority_group
  (`do_now | do_soon | explore | later`), estimated_time_minutes, is_international_only,
  target_schools (empty = all), place_id?, deadline_type (`arrival_relative | fixed_date | none`),
  deadline_days_offset?, fixed_deadline_date?, required_documents (JSON list), source_url,
  last_verified_at, is_active, created_by, updated_by. Office address/hours live on **Place**, not Task.
- **TaskDependency:** (task_id, depends_on_task_id). Must stay a DAG.
- **StudentTaskState:** student_id, task_id? (null for personal), is_personal, custom_title?,
  status (`not_started | in_progress | applied | done`; `applied` only for application tasks),
  due_date, completed_at?, is_dismissed, notes?.
- **Place:** name, type (government, clinic, bank, campus_office, ...), address, lat/lng,
  operating_hours (JSON 7-day), holiday_closures (JSON), phone, website, typical_wait_minutes?,
  associated_schools, last_verified_at, is_active. Single source of truth for offices.
- **GuidedApplication / GuideStep / StudentGuideProgress:** step types `info | question |
  checklist | link_out`; content_payload JSON; prerequisite_rule JSON (e.g. no study permit).
- **School:** name, short_name (DAL, SMU, MSVU, NSCC), city, website, includes_transit_pass
  (informational only), is_active. **Organisation:** name, type, school_id, is_verified (admin-only).
- **Consulate:** country_code, country_name, office_name, address, phone, email?, official_url, is_active.
- **TaskFeedback** (one per student per task, is_helpful, comment ≤ 500), **ProblemReport**
  (reason `wrong_information | scam | spam | harassment | other`, status `open | resolved |
  dismissed`, action_taken, handled_by), **AssistantUnansweredLog** (normalized_query,
  student_type, occurrence_count, last_asked_at, is_addressed).
- **Audit log:** every admin change to tasks, guides, places, emergency data records user, time, diff.

## 7. Business rules

**Auth (F1):** email lowercased; password ≥ 8 chars with ≥ 1 letter and ≥ 1 number; hash with
Argon2id or bcrypt (cost ≥ 12). Sign-up with an existing email gets a generic response (#6 owns
sign-up copy; #5 owns sign-in). Verification link: 24 h, single use; resend cooldown 60 s;
email and Google sign-ups both get an activation email, and an unverified account can only sign in,
resend the link, log out and see Emergency until the link is opened (requirement changed 24 Oct
2026; API routes use `VerifiedUser` → 403, the web app sends them to `/check-email`). Sign-in: one generic error for any
bad credentials; 10 failures in 15 min → 15-min lockout ("Too many attempts"). "Remember me" =
30-day refresh token; unticked = session ends with the browser. Reset link: 1 h, single use.
Google sign-in links to an existing account after email verification. Admins are seeded by the
team, single admin role, `/admin/*` refuses non-admins.

**Onboarding/profile (F2):** five questions (school, program?, arrival date — future allowed,
within ±12 months of today per the #13 UI,
home country, international?), resumable mid-way. Changing arrival_date, school or
is_international recalculates tasks, deadlines and locks. Address is optional, never shown to
others, **never a prerequisite**.

**Checklist (F3):**
- Visible iff `is_active AND (NOT is_international_only OR student.is_international) AND
  (target_schools empty OR student.school_id IN target_schools)`. Bus-pass visibility uses the
  task's school list only.
- Deadline = arrival_date + offset, or fixed date, or none. ≤ 3 days → warning (orange); past →
  overdue (red) and promoted to `do_now`. Personal-task dates never move.
- Locked if any prerequisite is not `done` or `applied`; changing a locked task's status is
  allowed with a non-blocking warning. Unlocks/re-locks are immediate.
- Cycle validation (DFS or Kahn) on every dependency write: admin edits and seed loading. Report
  the cycle path.
- Seed must include "Study permit" and "File taxes" tasks (#20 depends on them).

**Guides (F4):** SIN guide has 6 steps with a study-permit branch; "no permit" cannot reach the
application step; finishing sets SIN to `applied` and unlocks Bank account. Visit pack: documents
(ticks shared with task), address + maps link, today's/tomorrow's hours, phone, typical wait,
directions (open phone maps app with the address).

**Assistant (F5):** answers only from admin-verified content with source links, never outside
links; fallback "I don't have verified information" logs the question; fixed redirect for
immigration/tax/legal advice; fallback contact depends on student type. Retrieval < 500 ms p95,
answer ≤ 6 s; admin edits indexed within 5 min, nightly refresh, deactivated content removed,
**never index student data**. Limit 30 questions/student/day (admin-configurable), resets at
midnight Halifax time.

**Notifications (F6):** one email each at T-7/T-3/T-1 days, never repeated, skipped if done,
unverified, or muted. Next-step: one email + toast when completing a task unlocks others (not on
undo). Weekly summary Monday 08:00 Halifax time. Three notification switches; RFC 8058 one-click
unsubscribe without login. Settings (#62a) must exist before #60/#61.

**Safety (F7):** sections 911, campus security (per school), mental-health crisis line, 811,
non-emergency police; consulate by home_country else Global Affairs Canada link; offline-capable;
emergency icon in the global header.

**Feedback (F8):** one helpful/not-helpful per student per task (changeable), not on personal
tasks; reporting the same thing twice updates the first report.

## 8. Non-negotiables

- **Never accept, log, or store SIN numbers or financial credentials**, including in guide responses.
- Personal tasks are private: never in admin views, feedback ranking, telemetry, or the assistant index.
- Address encrypted at rest; never shown to others.
- All time logic (deadlines, daily limits, schedules) uses `America/Halifax` (`settings.tz`).
- Generic auth errors (no account enumeration). Status codes: 400, 401, 403, 404, 409, 422, 429.

## 9. Coding conventions

- `async def` endpoints; async SQLAlchemy sessions via `Depends(get_db)`.
- Explicit Pydantic v2 schemas for every input/output; `model_config = ConfigDict(from_attributes=True)`
  for ORM serialization.
- Business logic in `app/services/`; handlers in `app/api/v1/` stay thin.
- Seed loaders are idempotent: upsert by natural key (`slug`, `short_name`, `country_code`).
- MySQL portability: give every `String` a length (`String(255)`) because indexed VARCHARs need one;
  use integer primary keys (`id: Mapped[int] = mapped_column(primary_key=True)`, per the ERD),
  `JSON` for JSON columns, and store
  timestamps as UTC (MySQL DATETIME has no timezone; convert to `settings.tz` in services). DDL is
  not transactional on MySQL, so a failed migration can leave partial changes. Keep migrations
  small and reversible. Seed upserts go through `app.seed.loader.upsert` (ORM select-then-update by
  natural key, so tests can run it on SQLite). Use `sqlalchemy.dialects.mysql.insert(...)
  .on_duplicate_key_update` only for hot-path upserts, and then test them against a real DB.
- Tests must not need MariaDB: CI has no DB service. Use the `db`/`client` fixtures and avoid
  dialect-only SQL in code paths under test. Check a migration's DDL offline with
  `DATABASE_URL=mysql+aiomysql://u:p@localhost/x alembic upgrade <prev>:<rev> --sql`.
- Use `Annotated[AsyncSession, Depends(get_db)]` for dependencies (ruff B008 rejects `= Depends()`).
- Every new route or service gets pytest coverage. Run `ruff check . && ruff format --check . && pytest`
  before committing.
- Reference GitLab issue numbers in commit messages (and in comments where it explains a rule).
- The course rubric (§12) grades coverage (> 75 %), TDD commit history, smells and documented
  design principles. Commit failing tests before the implementation and keep the README evidence
  current.

## 10. Open questions for Group 6 (defaults in use until answered)

Q4 admin roles (default: seeded, single role) · Q5 bus-pass rule (task school list) · Q6 org
member powers (badge only) · Q10 offices only in Places (yes) · Q11 add study permit / file taxes,
drop address prerequisite (yes) · Q12 typical wait on Place (yes) · Q13 content owners and the
15 consulate countries (unknown) · Q15 nearest office (maps link) · Q16 assistant provider and
cost cap (unknown) · Q17 email only, Halifax time (yes) · Q19 account deletion (later).

**Team decisions pending:** vector store for the assistant now that the DB is MariaDB (the ERD
drafts `knowledge_chunks.embedding` as JSON with in-app similarity; a separate vector service is
the alternative). Whether the GitLab runner can reach `db-5308` for DB-backed tests against TEST.
ERD open questions: `organisations` fields
from #50; `student_task_states` keyed to user vs profile.
The ERD should be updated for the emergency tables
as built: `emergency_contacts` (#130) uses `section` (the API field) instead of `category`, plus
`slug` and `sort_order`; `consulates` (#131) adds `city` and `last_verified_at`. Each MR updates
its own ERD box.

## 11. Current status (27 Nov 2026, `develop` @ 634d269; v0.2.1 on `main`)

- **Backend API on develop** (`/api/v1`, every app route needs `VerifiedUser`):
  - `health`; `auth` (sign-up, verify, login with Remember me and lockout, refresh, logout, me,
    forgot/reset password, Google `start | callback`); `schools`; `onboarding` GET/PATCH +
    `complete`; `emergency` (school's campus rows + home-country consulate, offline-cached).
  - `checklist`: grouped list with server-side urgency and progress (#168), status PATCH with
    `unlocked`, personal tasks CRUD; `checklist/tasks/{id}` (task page), `/documents` ticks,
    `/visit-pack` (#55), `/feedback` GET/PUT (#59), `/report` POST (#48), `/guide` GET/PUT +
    `/guide/finish` (#23/#24); `places/{id}`.
  - `assistant`: conversation + messages (#170), OpenRouter answers grounded in the student's
    checklist (#173), daily limit (#115), unanswered log (#189).
  - `notifications`: settings (#185), deadline reminders and next-step emails (#60/#61), weekly
    summary (#187); `unsubscribe` one-click (RFC 8058, #186). Jobs run in the compose `scheduler`
    service (`python -m app.jobs.reminders`).
  - `admin/*` (403 for students): `tasks` (A1), `places` (A2), `schools`, `organisations` +
    invites (A3), `consulates` (A4), `reports` queue (A5, `api/v1/admin_reports.py`),
    `emergency-contacts` (A10). Every admin area goes handler → service (`services/admin_*.py`, domain
    errors) → models; the only DB access left in `api/` is `deps.py` loading the signed-in user (#202).
  - Shared helpers (#202): `api/v1/errors.py` (`unprocessable()` for 422, the `CHECKLIST_ERRORS`
    table), `services/slugs.py` (`slugify`, `free_slug` for admin-created rows),
    `core.url_tokens.generate_url_token()` for every emailed/URL token (#199 split `core/security.py` into `passwords`, `url_tokens` and `jwt_tokens`). Status codes in handlers use
    `fastapi.status` names, not literals (DPy magic numbers).
- **Auth:** short-lived access JWT (15 min) + rotating refresh token, both HttpOnly cookies;
  Remember me = 30-day refresh. `app/api/deps.py`: `CurrentUser` (401), `VerifiedUser` (also 403
  until the email is verified), `OptionalUser` (None when signed out), and the admin dependency
  (403 for students). Tests sign in with the `signed_in` fixture (sign up, verify via the fake
  `outbox`, log in); `tests.helpers.complete_onboarding` finishes onboarding. Google sign-in (#10)
  is a server-side code flow with PKCE and needs `GOOGLE_CLIENT_ID/SECRET`.
- **Migration head:** `d6a2c8e4f173` (student address, #15), after `c4e8a2f6b917`
  (assistant_unanswered_log). `f6b1a4c8d329` is a merge migration. `tests/test_migrations.py` runs the chain up and down on SQLite, so a second
  head fails CI: when two open MRs add a migration, the second to merge moves its `down_revision`.
- **Frontend on develop:** auth, onboarding, Profile + Edit my answers, checklist home, task page
  (ticks, Where to go, guide button, Was this helpful?), personal tasks, SIN guide player, place
  page, Ask page, Emergency page (offline) with consulates, notification settings, next-step
  toast, unsubscribe page; admin Tasks, Places, Schools, Organisations, Consulates, Emergency, Feedback (#49: worst
  first, fewer than 3 responses listed apart, anonymous comments; `app/services/admin_feedback.py`).
  `src/api/index.js` (and `src/admin-api/index.js` for the admin clients) switches every client between
  mock and real with `VITE_USE_MOCK_API`; screens import clients and contract constants only from them.
- **Still missing (owner), 29 Nov:** every story's endpoints are built (the address, #15, last).
  Left: frontend smell fixes (#179-#181, unassigned; the scan and baseline reports are #182),
  A11 beyond the
  daily limit and A8 roles (no stories; PRD defaults), real task/place content (#108, Q13), and
  the guide editor recording who saved (guides keep only `version`).
- **CI:** `backend-lint`, `backend-code-quality`, `backend-test`, `backend-smells` (DPy 0.0.7,
  report-only), frontend install/lint/code-quality/test/build, `frontend-smells` (#182,
  report-only), and `docs-links`, which runs on
  every pipeline so a docs-only MR still gets one (#104). Pipelines must succeed before merging.
  `backend-test` and `frontend-test` measure line coverage and fail below 75 % (#203; settings in
  `[tool.coverage]` of `backend/pyproject.toml` and `test.coverage` of `frontend/vite.config.js`;
  run locally with `pytest --cov` and `npm run test:coverage`). Keep the backend's
  `concurrency = ["greenlet", "thread"]`: without it SQLAlchemy async code reads as uncovered.
- **TDD evidence:** `docs/tdd.md` (6 columns: Issue, Behaviour, Red, Green, Refactor, Author). Add
  your row in the MR, at the end of the table. Every open MR appends there, so the second to merge
  usually needs a one-line conflict fix (keep both rows). If you rebase, update the hashes in your
  row.
- **Ownership:** auth, Ask/assistant, notifications and coverage Kabilan (kcppillai); admin Tasks,
  Places, Schools, Organisations, Emergency screens and TDD backfill Ifeyinwa (jideebeogu); SIN
  guide and onboarding/profile UI Kanika (gogna); checklist/task UI, emergency UI, next-step toast,
  feedback ranking, address Sabrina (shehar); Daryl (narh): checklist/task page/emergency/visit
  pack/feedback/report backends, CI (#161, #104), and the items marked Daryl above.

## 12. Grading rubric (CSCI 5308 F26) — how the project is judged

The course rubric (39 marks) grades the codebase and repo, not only the demo. Work so the repo
scores well on every line below; when a change affects one of them, keep the evidence current.

| Area (marks) | Full marks require | What it means for us |
|---|---|---|
| **Functional demo (6)** | Functionality 4: flawless, covers **100% of the committed story points**. Aesthetics 2: user-centric, consistent look and feel (palette, typography, navigation) | A demo **from a local machine caps functionality at 2/4**, so demo from the course VM. Keep the design tokens (#3) consistent across pages |
| **Documentation (7)** | Dependencies 2: every dependency **with install/config commands**. Build/deploy 3: detailed, from scratch. Usage scenarios 2: detailed use cases for **all** implemented features | All of it must be in or linked from the root `README.md` (other `.md` files are fine if the README links them). Add a usage scenario whenever a feature ships |
| **CI/CD (4)** | Build 1: a build stage that succeeds. Test 2: tests run in CI and pass. Code quality 1: **at least GitLab's default Code Quality analysis** | Every job green on `develop`. Code Quality jobs exist (#161, #175, #182); a backend build stage is still needed (see gaps) |
| **TDD (8)** | Coverage 3: all scenarios incl. border conditions, **> 75 % line coverage**. Integration tests 2. Test best practices 1: no test smells, duplicate or flaky tests. TDD adherence 2: test-first most of the time | **The README must list commit hashes that show TDD** (failing test committed before the code that passes it), or TDD counts as not followed. Applies to work after the TDD lecture |
| **Quality (14)** | Design principles 4: SOLID, cohesion, coupling followed throughout. Architecture / design / implementation smells 2 each: almost none. Clean code 4: small methods, comments explain *why*, no double negatives | **The README must explain how design principles are followed, with metric values (e.g. LCOM) and code examples, or design principles score 0.** Provide one smell report CSV per category (architecture, design, implementation), each with an extra column justifying every instance that is not refactored. No DesigniteJava for Python/JS, so use any applicable tool or do it by hand |

**Working rules that follow from the rubric:**
- **TDD commits (do this now):** for new behaviour, commit the failing test first
  (`test(#NN): …`), then the code that makes it pass (`feat(#NN): …`), and keep them as separate
  commits (no squashing them together). Record each cycle's hashes in `docs/tdd.md` (linked from the
  README's "Test-driven development" section) as soon as the MR merges, rather than collecting
  them at the end. No cycles were recorded before 23 Oct 2026; `0b347f8` is a test fix, not a cycle.
- **Border conditions:** cover limits explicitly (e.g. 60 s resend cooldown at 59/60/61 s, the
  ±12-month arrival range at its exclusive bounds, 10 failures in 15 min, 500-char comments).
- **Integration tests:** API tests through the `client` fixture (real routing, services and DB)
  count as integration tests; keep unit tests for pure service logic.
- **Test hygiene:** no sleeps or wall-clock dependence (inject `today`/clocks), no shared state
  between tests, one behaviour per test, no copy-pasted tests (parametrize instead).
- **Design:** thin handlers → services → models (§9) is our main cohesion/coupling story; keep
  services free of FastAPI types (raise domain errors, map them to HTTP in the handler, as
  `app/services/onboarding.py` does) so the README can show it with real examples.

**Gaps as of 27 Nov 2026** (`develop` @ 634d269):
- Done: Code Quality jobs (#161), DPy smell job (#175), smell reports with justifications in
  `docs/smells/` (#176–#178), docs link check (#104), TDD log with refactor column (#163),
  frontend smell scan + `frontend-smells` job + baseline reports (#182), line coverage in both
  test jobs with a 75 % threshold and Cobertura reports (#203; 3 Dec: backend 98 %, frontend
  98.35 %; README "Test coverage (#203)").
- No backend build stage (only `frontend-build`); a `docker build` of `backend/` would cover it.
- README still lacks the design-principles section with metric values (e.g. LCOM from DPy's
  metrics output) and code examples; without it design principles score 0.
- Frontend smells: the baseline in `docs/smells/frontend-*.csv` (#182: 19 architecture, 35
  design, 425 implementation) is all `open`. Fixing or justifying each instance (#179–#181) is
  unassigned; the backend reports (#176–#178) show the expected write-up.
- The demo must run on the course VM (§4b), not a laptop.
