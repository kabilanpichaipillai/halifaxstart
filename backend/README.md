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

## API by feature

Every route is under `/api/v1`. Unless a feature says otherwise, student routes need a signed-in
student whose email is verified (401 signed out, 403 "Verify your email to continue"), and every
`/admin/...` route needs an admin (401 signed out, 403 for a student). Route handlers in
`app/api/v1/` stay thin; the rules live in `app/services/`. The live list, with request and
response shapes, is at <http://localhost:8000/docs>.

Test files are integration tests: they call the routes through the app with a real (SQLite)
database, so a test passes only when the route, service and tables work together.

### Accounts and sign-in (#4-#10, #14)

Email sign-up with a verification link, log in with "Remember me", password reset and Continue with
Google. The table under [Auth endpoints](#auth-endpoints-5-log-in-6-sign-up) has the details of
the first ones.

| Route | What it does |
|---|---|
| `POST /auth/signup`, `POST /auth/verify-email`, `POST /auth/resend-verification` | Create the account, confirm the email, send a new link (once per 60 s) |
| `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | Sessions in HttpOnly cookies; 10 failures in 15 minutes lock the account for a while |
| `GET /auth/me`, `PATCH /auth/me` | The signed-in student; save the display name (#14) |
| `POST /auth/forgot-password`, `POST /auth/reset-password/check`, `POST /auth/reset-password` | Reset link by email (#9); the same answer whether or not the email has an account |
| `GET /auth/google/start`, `GET /auth/google/callback` | Continue with Google (#10) |
| `POST /admin/login` | Admin console sign-in: only admins get a session |

Code: `services/auth.py`, `sessions.py`, `password_reset.py`, `google_auth.py`, `email.py`.
Tables: `users`, `refresh_tokens`, `login_attempts` (models: `user.py`, `email_token.py`).
Tests: `test_auth_*.py`, `test_token_rules.py`, `test_admin_login.py`, `test_require_admin.py`,
`test_create_admin.py`, `test_display_name.py`.

### Onboarding and schools (#13, admin #50)

Five questions (school, program, arrival date, home country, international or not) decide which
tasks apply. Answers are saved one screen at a time, so the student can stop and resume.

| Route | What it does |
|---|---|
| `GET /schools` | Active schools for question 1, from the database (not hard-coded) |
| `GET /onboarding`, `PATCH /onboarding` | Saved answers and the screen to resume on; 422 for an unknown school or country |
| `POST /onboarding/complete` | Finishes onboarding; 422 while a required answer is missing |
| `GET/POST /admin/schools`, `PUT /admin/schools/{id}`, `PATCH /admin/schools/{id}/active` | Admin: add, edit, turn schools on or off |

Code: `services/onboarding.py`, `profile.py`. Tables: `student_profiles`, `schools`.
Tests: `test_onboarding.py`, `test_admin_schools.py`.

### Checklist and task pages (#17-#22, #61, admin #121)

The core of the app. From the profile, `checklist_rules.py` picks the tasks that apply (school,
international or not), works out each due date from the arrival date, and `task_graph.py` locks a
task until the tasks it depends on are Done or Applied. Marking a task done returns the tasks it
unlocked, which also drives the next-step email (#61).

| Route | What it does |
|---|---|
| `GET /checklist` | The student's tasks with due dates (#22), locks (#20) and statuses (#21) |
| `GET /checklist/tasks/{id}` | The task page (#18); 404 when the task doesn't apply to the student (#19) |
| `PATCH /checklist/tasks/{id}` | Set the status; `unlocked` lists what it just unlocked (#61) |
| `PATCH /checklist/tasks/{id}/documents` | Tick or untick a document to bring |
| `POST /checklist/personal-tasks`, `GET/PUT/PATCH/DELETE /checklist/personal-tasks/{id}` | Private tasks only their owner ever sees (#21); 404 for anyone else's |
| `GET/POST /admin/tasks`, `GET/PUT /admin/tasks/{id}`, `PATCH /admin/tasks/{id}/active` | Admin task library: search, add, edit (including the place, #56), turn on or off |
| `POST /admin/tasks/{id}/verify` | Admin has checked the content: stamps "last checked" |

Code: `services/checklist.py`, `checklist_rules.py`, `task_graph.py`, `task_page.py`,
`next_step.py`, `admin_tasks.py`. Models: `task.py`, `student_task_state.py`, `user_document_tick.py`.
Tests: `test_checklist_api.py`, `test_checklist_rules.py`, `test_task_graph.py`,
`test_task_detail.py`, `test_personal_tasks.py`, `test_admin_tasks.py`, `test_task_loader.py`.

### Places and the visit pack (#55, #57, admin #56)

A place is an office: address, phone, hours per day and holiday closures. Tasks point to a place,
so changing an office's hours updates every task that uses it. The visit pack gathers what a
student needs for one visit.

| Route | What it does |
|---|---|
| `GET /places/{id}` | The place page an Ask source chip opens; 404 for an unknown or turned off place |
| `GET /checklist/tasks/{id}/visit-pack` | Documents, today's and tomorrow's hours, wait time and directions for one visit; 404 when the task has no office |
| `GET/POST /admin/places`, `PUT /admin/places/{id}` | Admin: add and edit places |
| `PATCH /admin/places/{id}/active` | A turned off place stops showing on task pages; tasks keep their link |

Code: `services/places.py`, `opening_hours.py`, `admin_places.py`. Model: `place.py`.
Tests: `test_places_api.py`, `test_visit_pack.py`, `test_opening_hours.py`, `test_admin_places.py`.

### Guided applications (#23, #24, admin #110)

A step-by-step guide (for now the SIN application) with questions that can branch. Progress is
saved, so the student continues where they stopped. Finishing marks the task Applied.

| Route | What it does |
|---|---|
| `GET /checklist/tasks/{id}/guide`, `PUT /checklist/tasks/{id}/guide` | The guide and the student's progress; 422 for an answer the guide doesn't offer |
| `POST /checklist/tasks/{id}/guide/finish` | Marks the task Applied and lists what unlocked; 409 until the guide can finish |
| `GET/POST /admin/guides`, `GET/PUT /admin/guides/{id}`, `PATCH /admin/guides/{id}/active` | Admin step editor: saving replaces the steps and bumps the guide's version |

Code: `services/guides.py`, `guide_flow.py`, `guide_content.py`, `admin_guides.py`.
Model: `guide.py` (guides and each student's progress).
Tests: `test_guides_api.py`, `test_guide_flow.py`, `test_guide_loader.py`, `test_admin_guides.py`.

### Ask, the assistant (#45-#47, #57, #188-#191)

Students ask questions in plain words. Answers come only from the content the student can see
(their tasks and the places those tasks use), read when the question is asked, so an admin's
change shows in the next answer. Guardrails refuse advice questions and SIN numbers and strip
links. See the root README for how the model and keyword answerers work.

| Route | What it does |
|---|---|
| `GET /assistant/conversation` | The current conversation, so it reopens where the student left it |
| `POST /assistant/conversation/messages` | Ask: 201 with the question and answer; 422 for a blank, too long or SIN question; 429 after today's limit; 503 when the model can't answer right now |
| `POST /assistant/conversations` | New conversation; the old one is kept |

Code: `services/assistant.py`, `knowledge.py`, `answerers.py`, `llm.py`, `openrouter.py`,
`assistant_fallback.py`, `guardrails/`. Model: `assistant.py` (conversations and messages).
Tests: `test_assistant_api.py`, `test_assistant_service.py`, `test_assistant_retrieval.py`,
`test_assistant_knowledge.py`, `test_assistant_freshness.py`, `test_assistant_guardrails.py`,
`test_assistant_answerers.py`, `test_openrouter_client.py`, `test_assistant_acceptance.py`.

### Daily limit and the Assistant monitor (#52, A7)

Each student may ask 30 questions per Halifax day; the admin can change the limit, and it applies
to the next question. Questions with no verified answer are logged by wording and student type
(never who asked), so admins can see what content is missing.

| Route | What it does |
|---|---|
| `GET /admin/assistant/summary` | Today's questions asked and unanswered, the estimated cost (asked x CA$0.01) and the limit |
| `GET /admin/assistant/unanswered` | Questions with no verified answer, most asked first; `?include_addressed=true` for all |
| `PATCH /admin/assistant/unanswered/{id}` | Mark addressed (or not); 404 "Question not found" |
| `PUT /admin/assistant/limit` | New daily limit, a whole number from 1 to 1000 |

Code: `services/assistant_usage.py`, `unanswered_log.py`, `app_settings.py`,
`admin_assistant.py`. Tables: `assistant_daily_usage`, `assistant_unanswered_log`, `app_settings`.
Tests: `test_assistant_limit.py`, `test_assistant_unanswered.py`, `test_app_settings.py`,
`test_admin_assistant.py`.

### Was this helpful? and Report a problem (#59, #111, admin #49, #112)

| Route | What it does |
|---|---|
| `GET/PUT /checklist/tasks/{id}/feedback` | The student's thumb and optional comment; one per student per task; 422 for a SIN |
| `POST /checklist/tasks/{id}/report` | Report wrong information, a scam, spam, harassment or other; reporting again updates the open report |
| `GET /admin/feedback`, `GET /admin/feedback/tasks/{id}` | Tasks ranked least helpful first; one task's anonymous comments |
| `GET /admin/reports`, `PATCH /admin/reports/{id}` | Report queue (open, resolved, dismissed); resolve, dismiss or hide the task; 409 when already handled |

Code: `services/task_feedback.py`, `admin_feedback.py`, `problem_reports.py`.
Tables: `task_feedback`, `problem_reports`.
Tests: `test_task_feedback.py`, `test_admin_feedback.py`, `test_problem_reports.py`.

### Emergency numbers and consulates (#63, #64, admin #162, A4)

Always available, even signed out: 911, campus security, crisis lines, and the consulate for the
student's home country when they are signed in.

| Route | What it does |
|---|---|
| `GET /emergency` | The emergency page; works signed in or not |
| `GET/POST /admin/emergency-contacts`, `PUT/PATCH .../{id}` | Admin: add, edit, turn numbers on or off; turned off numbers leave the page at once |
| `GET/POST /admin/consulates`, `PUT/PATCH .../{id}` | Admin: the same for consulates |

Code: `services/emergency.py`, `admin_emergency.py`, `admin_consulates.py`.
Models: `emergency_contact.py`, `consulate.py`.
Tests: `test_emergency.py`, `test_emergency_personalised.py`, `test_admin_emergency.py`,
`test_admin_consulates.py`, `test_consulate_seed.py`.

### Organisations and invites (#114)

An admin adds a partner organisation and creates a sign-up link for it, valid for seven days.
Students who sign up through the link belong to that organisation.

| Route | What it does |
|---|---|
| `GET/POST /admin/organisations`, `PUT /admin/organisations/{id}` | Admin: list, add and edit organisations |
| `POST /admin/organisations/{id}/invites` | A new invite link for the organisation |
| `POST /auth/invite/check` | Whether an invite link can still be used, so the sign-up page can say so |

Code: `services/organisations.py`. Model: `organisations.py`.
Tests: `test_admin_organisations.py`, `test_org_invites.py`.

### Address on Profile (#15)

Optional; only changes where the visit pack's directions start. Stored encrypted
(`student_profiles.address_encrypted`) and never shown to anyone else. Suggestions come from a
Photon (OpenStreetMap) server through the API (`ADDRESS_SEARCH_URL`).

| Route | What it does |
|---|---|
| `GET/PUT/DELETE /profile/address` | Read, save and clear the address; 422 for one holding a SIN |
| `GET /profile/address/suggestions?q=` | Suggestions from the 3rd character; none (never an error) when the search is down |

Code: `services/student_address.py`, `address_search.py`.
Tests: `test_student_address.py`, `test_address_search.py`.

### Notifications and emails (#60, #61, #185-#187)

Deadline reminders (7, 3 and 1 day before), next-step emails and a Monday weekly summary, each
with its own switch and a one-click unsubscribe. The `scheduler` service runs the jobs daily at
`REMINDER_HOUR` (08:00 Halifax); to run them by hand: `python -m app.jobs.reminders`.

| Route | What it does |
|---|---|
| `GET/PATCH /notifications/settings` | The three switches, all on until the student changes one |
| `POST /notifications/unsubscribe` | One-click unsubscribe from an email (RFC 8058); POST only, so link scanners can't unsubscribe |

Code: `services/reminders.py`, `reminder_rules.py`, `reminder_email.py`, `next_step_email.py`,
`weekly_summary*.py`, `notification_settings.py`, `templates/`. Models: `notifications.py`
(with `weekly_summary_log`). Tests: `test_reminder*.py`, `test_next_step_*.py`,
`test_weekly_summary*.py`, `test_notification_settings.py`, `test_unsubscribe.py`.

### Health

`GET /health` is the liveness check used by CI and the deployment (`test_health.py`).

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
