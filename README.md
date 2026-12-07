# HfxStart

**HfxStart** is a profile-driven onboarding checklist for new post-secondary students arriving in
Halifax, Nova Scotia (Dalhousie, Saint Mary's, MSVU, NSCC). A few onboarding questions filter a
library of Halifax-specific tasks (SIN, MSI health coverage, banking, transit pass, ...) down to the
ones that apply, in the right order, with real addresses and deadlines.

## Repository layout

```text
backend/               FastAPI API, Alembic migrations, pytest suite  -> see backend/README.md
frontend/              React + Vite student app and admin console      -> see frontend/README.md
docker-compose.yml     local stack: MariaDB 10.11 + API + web (nginx)
docker-compose.vm.yml  course VM: API + web, using the course MariaDB server
.gitlab-ci.yml         backend-* and frontend-* jobs, each run only when its folder changes
```

## Dependencies

| Need | Version | For |
|---|---|---|
| Python | 3.11 or newer (CI and Docker use 3.12) | the API (`backend/`) |
| Node.js and npm | Node 18 or newer (20 LTS recommended) | the web app (`frontend/`) |
| MariaDB | 10.11 (the course server), or the `db` service in `docker-compose.yml` | the database |
| Dal VPN | | reaching the course database `db-5308.cs.dal.ca` from off campus |
| Docker with Compose | optional | running the whole stack in containers |
| OpenRouter key | optional | model answers in Ask; without it, answers come from the checklist by keyword |

Main libraries, installed by `pip install -e ".[dev]"` and `npm ci`:

| Backend (`backend/pyproject.toml`) | Frontend (`frontend/package.json`) |
|---|---|
| FastAPI 0.115+, Uvicorn | React 18.3, React Router 6.28 |
| SQLAlchemy 2.0 (async, `aiomysql`), Alembic 1.13+ | Vite 5.4 |
| Pydantic 2, pydantic-settings | Vitest 2.1, Testing Library, @vitest/coverage-v8 2.1 (#203) |
| Argon2 (passwords), PyJWT, httpx | ESLint 9, eslint-plugin-sonarjs, dependency-cruiser, jscpd |
| pytest, pytest-asyncio, aiosqlite, Ruff (dev), pytest-cov (dev, #203) | |

## Quick start for the demo (no Docker)

The web app has two modes, set by one line in `frontend/.env.local`
(copy `frontend/.env.example` the first time):

- `VITE_USE_MOCK_API=true`: **mock mode**. Sample data lives in the browser; no backend or database.
- `VITE_USE_MOCK_API=false`: **real backend**. The app calls the API on port 8000, which uses the
  database in `backend/.env`.

Vite reads this line only when it starts, so restart `npm run dev` after changing it.

### Real backend

Connect to the Dal VPN first (the database is on the Dal network). Then, in terminal 1:

```bash
cd <repo>
lsof -ti :8000 | xargs kill                    # stop a backend that is still running (macOS/Linux)
git checkout develop && git pull               # run the latest merged code
cd backend
source .venv/bin/activate                      # Windows: .venv\Scripts\activate
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Check <http://localhost:8000/docs>: the API page should load. In terminal 2:

```bash
cd <repo>/frontend
sed -i '' 's/^VITE_USE_MOCK_API=.*/VITE_USE_MOCK_API=false/' .env.local   # GNU sed: sed -i '...'
npm run dev
```

- Student app: <http://localhost:5173/login>
- Admin console: <http://localhost:5173/admin/login> (an admin account on that database; passwords
  are shared privately by the team and never committed)

### Mock mode

```bash
cd <repo>/frontend
sed -i '' 's/^VITE_USE_MOCK_API=.*/VITE_USE_MOCK_API=true/' .env.local
npm run dev
```

- Admin console: <http://localhost:5173/admin/login> with `admin@dal.ca` / `Admin-demo-pass1!`.
- Student app: the seeded student in `frontend/src/api/mockAuthApi.js` (`SEEDED_EMAIL`,
  `SEEDED_PASSWORD`), or sign up a new one.

### Admin and student side by side

Both apps are on `localhost:5173`, so one browser keeps one sign-in. Use two browsers (for example
Chrome for the admin console, Safari for the student app) or a normal and a private window. Both use
the same backend, so a change made in the admin console shows in the student app after a refresh.

### If a page says "Could not load"

1. Check the mode: `grep VITE_USE_MOCK_API frontend/.env.local`.
2. Real backend: is terminal 1 still running, and is the VPN connected? An error there shows the
   cause on its last line.
3. `Address already in use` when starting the API: another backend is still running; run the
   `lsof ... | xargs kill` line again.
4. Tests always run in mock mode, whatever `.env.local` says:
   `VITE_USE_MOCK_API=true npx vitest run`.

## Run everything with Docker

```bash
docker compose up --build
```

- Web app: <http://localhost:8080> (nginx serves the React build and proxies `/api` to the API)
- API docs: <http://localhost:8000/docs>
- MariaDB: `localhost:3306`, database/user/password `hfxstart`

Optional settings (ports, the course DEVINT database, real API or mock) go in a root `.env`;
see `.env.example`. Set `VITE_USE_MOCK_API=false` there and rebuild for the web app to call the
real API; with `true` it uses in-browser sample data.
Continue with Google needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in that root `.env`
(`backend/.env` is not copied into the image); see `.env.example` for the redirect URI to register.

Ask answers (#47) come from a free [OpenRouter](https://openrouter.ai) model. Each teammate uses
their own key; it lives only in the git-ignored root `.env` and is never committed:

1. Create a free account and a key at <https://openrouter.ai/settings/keys>.
2. Pick a current free model on <https://openrouter.ai/models?max_price=0>. Its id ends in
   `:free`. Free model names change, so the repo deliberately has no default.
3. Add both to the root `.env` (see `.env.example`), then `docker compose up --build`:

   ```bash
   OPENROUTER_API_KEY=sk-or-...
   ASSISTANT_MODEL=<model-id>:free
   ```

Without a key and a model, answers come from the checklist by keyword. Free models are rate
limited: when the model is busy or down, Ask shows "try again" with a Retry button. A model slower
than 5 s (`ASSISTANT_TIMEOUT_SECONDS`) is cut off and the keyword answer is given instead, so
answers arrive in about 6 s (#190).
Switching provider is a settings change (`LLM_PROVIDER`, see `backend/.env.example`). Details:
`frontend/README.md`, "Ask (#57)".

Whichever provider answers, the same guardrails apply (#188, `backend/app/services/guardrails/`).
A question asking for immigration, tax or legal advice ("Should I apply for PR?", "Can I appeal
my visa refusal?") gets a fixed message pointing to the international office, IRCC and the CRA,
and never reaches the answerer. Factual questions on the same subjects ("How do I file my
taxes?") are still answered from the checklist. No answer keeps a web or email address, not even
one typed into a task's description; the source chips are the only links. Keyword answers quote
the one or two sentences of the matching task that the question is about.

A question with no verified answer gets "I don't have verified information on that." plus who can
help (#189): an international student is sent to their international student office (by name and
phone, with a chip, once an admin gives the "Check in with your international student office" task
a place), a domestic student to student services at their school. The question is saved in
`assistant_unanswered_log` for admins (A7): one row per wording and student type, counting how
often it was asked and when last, and never who asked. Answered, advice and refused questions
are not logged.

Retrieval (#46, `backend/app/services/knowledge.py`) searches only the content that applies to
the student: their school's tasks, international-only tasks only for international students, and
the active places those tasks point to. A Dal student asking about a bus pass gets the U-Pass that
is included in fees, an SMU student the student bus pass. A question matching nothing finds
nothing, so the assistant says it has no verified information. A lookup takes about 10 ms. Tests:
`backend/tests/test_assistant_retrieval.py` (#191).

The assistant always answers from the current admin content (#45): tasks with their guide steps,
and places. It reads them when the question is asked instead of keeping a copy in a search index,
so when an admin changes an office's hours, turns off a task or office, or edits a guide, the very
next question uses the new version (the story allows 5 minutes) and there is no nightly refresh
to run. With the model (`LLM_PROVIDER=openrouter`), it is shown every item the student can see,
keyword matches first, so it can match a question by meaning ("health insurance" finds MSI); an
answer that cites none of those items gets the "no verified information" reply. Personal tasks,
notes and anything else about the student are never part of it. To try it: as an admin, change
the Service Canada hours in Admin → Places, then ask "When is Service Canada open?". Tests:
`backend/tests/test_assistant_freshness.py`.

The story's acceptance criteria are tests (#190, `backend/tests/test_assistant_acceptance.py`):
10 questions from the seeded content each get the right task as their first source, 5 off-topic
questions get the "don't have verified information" answer, "Should I apply for PR?" gets the
advice redirect, no answer contains a link, and each answer arrives within 6 s, including when
the model hangs.

Each student can ask 30 questions a day (#52, `ASSISTANT_DAILY_LIMIT`). The 31st gets `429` with
`Retry-After` set to the seconds until midnight in Halifax, when the count starts again (one
`assistant_daily_usage` row per student per day, so nothing has to reset it). Only answered
questions count: one refused for a SIN or a blank, or one the model couldn't answer (503), doesn't
use up the limit. To try it, set `ASSISTANT_DAILY_LIMIT=2` in `backend/.env`, ask three
questions, and the third is refused. The Ask page then says "You’ve reached today’s limit — try
the checklist or come back tomorrow." with a link to the checklist.

An admin can change the limit without a deploy: it is saved in `app_settings` under
`assistant_daily_limit` (with who changed it and when) and applies to the very next question.
`ASSISTANT_DAILY_LIMIT` is only the default until then, or if the saved value isn't a positive
whole number. Admins change it on **Admin → Assistant** (below).

Deadline reminders (#60) are sent by the `scheduler` service every day at 08:00 Halifax time
(`REMINDER_HOUR`); locally they land in Mailpit at <http://localhost:8025>. To see one without
waiting:

1. Sign up, open the activation link in Mailpit, and finish onboarding.
2. On the checklist, add a personal task due 7 days from today (or pick a task whose due date is
   3 days or 1 day away).
3. Run `docker compose exec scheduler python -m app.jobs.reminders`: an email titled
   "<Task> is due in 7 days" arrives, with an "Open task" button (plus one for any other task due
   within 7 days). Running it again sends nothing.

Reminders go out 7, 3 and 1 day before each unfinished task, never twice, and not for finished
(done or applied) tasks, unverified accounts, or students who muted reminders.

Notification settings (#185) are on Profile → **Notifications**: three switches (Deadline
reminders, Next-step notifications, Weekly summary), all on until the student changes one. To try
it:

1. Sign in and open Profile → Notifications.
2. Turn off **Deadline reminders**: "Saved" appears, and the switch is still off after a reload.
3. Run the reminder job again (step 3 above): no reminder arrives for that student. The other two
   switches are unchanged.

Next-step notifications (#61) tell a student what they can do now. When finishing a task (Done or
Applied, from the checklist, the task page or the end of the SIN guide) unlocks others:

- **Email:** one email, "You finished Apply for a Social Insurance Number (SIN): here's what's
  next", whose first line reads "You can now: Open a bank account, File your taxes", with a link to
  each unlocked task and an **Open checklist** button. There is one email per completion however
  many tasks it unlocks. Nothing is sent when nothing was unlocked, on undo, for personal tasks, or
  when the **Next-step notifications** switch is off. The footer and mail-app button unsubscribe
  from next-step emails only (#186).
- **Toast:** ticking the task on the checklist shows a toast card with the same list as links. It
  stays until **Dismiss** is pressed and disappears if the task is unticked. The toast shows even
  with the switch off, because the switch only controls email.

To try it locally: as an international student, tick **Apply for a Social Insurance Number** on
the checklist. The toast names Open a bank account and File your taxes, and the email arrives in
Mailpit (<http://localhost:8025>). Tick **Get a Canadian phone plan**: no toast and no email,
because it unlocks nothing.

**Was this helpful?** (#59) is the last section of every library task page. To try it:

1. Open any task from the checklist and scroll to the bottom. Press **Yes** or **No**: it saves at
   once and says "Thanks — we review feedback every week."
2. A comment box (optional, up to 500 characters) appears. Type a comment and press **Send
   comment**.
3. Leave the page and open the task again: your thumb and comment are still there.
4. Press the other thumb: it replaces your answer (one per student per task) and keeps the comment.
5. Open a personal task: it has no feedback section.

A comment with a SIN in it is refused and never sent. Feedback is stored in `task_feedback`
(`GET`/`PUT /api/v1/checklist/tasks/{id}/feedback`).

**Admin → Feedback** (A6, #49) ranks tasks by how unhelpful students found them. To try it:

1. As three or more students, answer **Was this helpful?** on the same task (for example two
   **No** and one **Yes**, with a comment or two).
2. Sign in to the admin console (`/admin/login`) and open **Feedback** in the menu. The **Ranking**
   table lists task · thumbs up · thumbs down · % helpful · comment count, least helpful first
   (ties: more thumbs down first, then by title). Tasks with fewer than 3 responses are in **Not
   enough data yet** below it.
3. Click a task: its totals and every comment, newest first, marked Helpful or Not helpful. No
   comment says who wrote it.
4. **Open in editor** opens that task in Admin → Tasks.

The pages read `GET /api/v1/admin/feedback` and `GET /api/v1/admin/feedback/tasks/{id}`
(admins only; 403 for students). With the in-browser mock (`VITE_USE_MOCK_API=true`) the page
shows sample answers on the admin mock's tasks instead.

**Prepare my visit** (#55) gets a student ready for an office visit. To try it:

1. Open **Get a Social Insurance Number (SIN)** from the checklist and press **Prepare my visit**
   under Where to go.
2. Tick the documents you already have. The same ticks show on the task page.
3. Check today's and tomorrow's hours (a holiday says "Closed" with its name) and the typical wait.
4. Press **Get directions**: the maps app opens with bus directions to the office, from your saved
   address (see **Address** below) or else from your campus.
5. Press **Print or save as PDF** and choose "Save as PDF" in the print dialog to keep a copy.

A task with no office has no **Prepare my visit** button. The page reads
`GET /api/v1/checklist/tasks/{id}/visit-pack`.

**Address** (#15) is optional: nothing in the app needs it. It only changes where the visit
pack's bus directions start. To try it:

1. Open **Profile**. The Address section says "I don't have an address yet" and "Used to find the
   nearest office and directions. Never shown to anyone else."
2. Type at least 3 characters of your street address. Suggestions near Halifax appear under the
   field; pick one with the mouse, or with the arrow keys and Enter. If nothing matches, you can
   save the address as you typed it.
3. Press **Save address**. The address shows as a card, and it is still there when you come back.
4. Open **Prepare my visit** on the SIN task: directions now start from your saved address.
5. Press **Clear** on the card to remove it. Directions start from your campus again.

The address is encrypted in the database (`student_profiles.address_encrypted`) and no other
student or admin screen ever shows it. An address holding a SIN is refused. The routes are
`GET`/`PUT`/`DELETE /api/v1/profile/address` and `GET /api/v1/profile/address/suggestions?q=`.
Suggestions come from [Photon](https://photon.komoot.io), an OpenStreetMap geocoder, through the
API, so the browser never contacts it. Set `ADDRESS_SEARCH_URL` to another Photon server, or leave
it empty to turn suggestions off.

**Report a problem** (#111) is under Was this helpful? on every library task page. To try it:

1. Open a task and press **Report a problem** at the very bottom.
2. Choose a reason (Wrong information, Scam, Spam, Harassment or Other) and, if you like, add a
   comment of up to 1000 characters. Other needs a comment.
3. Press **Send report**: the form closes and the page says "Thanks, we'll look into it."
4. Report the same task again: it updates your first report instead of adding a second one.

A comment with a SIN in it is refused and never sent. Reports are stored in `problem_reports`
(`POST /api/v1/checklist/tasks/{id}/report`) and wait in the admin report queue (A5, #112):

1. Sign in at `/admin/login` and choose **Reports** in the menu. The **Open** tab lists each report
   with the task, reason, comment and how old it is. It never says who reported it.
2. Press **Resolve** or **Dismiss**: the report moves to that tab with your email and the date.
3. Press **Hide item** when the task itself is wrong: students stop seeing the task at once, and the
   report is filed under Resolved as Hidden. Turn the task back on from **Tasks** when it is fixed.

Every email can be unsubscribed from in one click, without signing in (#186):

- **Footer link.** A deadline reminder ends with "Turn off deadline reminders". It opens
  `/unsubscribe?token=...&type=deadline_reminders`, which turns that type off and shows "You're
  unsubscribed" with a **Manage all notifications** link. A broken or unknown link says so.
- **Mail app button.** Each reminder also carries `List-Unsubscribe` and
  `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers (RFC 8058). Gmail and Outlook show
  their own Unsubscribe button and `POST` to
  `{FRONTEND_URL}/api/v1/notifications/unsubscribe?token=...&type=...`. Only a `POST` unsubscribes,
  so link scanners opening the address change nothing.

To try it locally, open a reminder in Mailpit, click "Turn off deadline reminders" in a private
window (signed out), then run the reminder job again: nothing arrives. Mailpit's "Headers" tab
shows the two `List-Unsubscribe` headers.

The weekly summary (#187) goes out on Mondays at 08:00 Halifax time, in the same `scheduler` run
as the reminders. "Your week: N tasks left" shows progress the way the checklist counts it
("40% done: 6 of 15 tasks"), the next three deadlines (unfinished, due today or later) and an
**Open my checklist** button, with the same one-click unsubscribe footer and headers. It is not
sent if every task is done, the student joined under 2 days ago, the email isn't verified,
onboarding isn't finished, or the Weekly summary switch is off. It is logged before it is sent
(`weekly_summary_log`, one row per student per week), so running the job twice on a Monday sends
nothing the second time. To see one, run the reminder command above on a Monday (it sends nothing
on other days) with an account at least 2 days old.

**Admin → Assistant** (A7, #52b) shows how students use Ask and what it can't answer yet. To try it:

1. Sign in at `/admin/login` and choose **Assistant** in the menu.
2. The cards show today's numbers (Halifax day): questions asked, questions with no verified answer,
   an estimated cost (questions asked × CA$0.01, a rough guide to model spend, not a bill) and the
   daily limit.
3. Change **Daily question limit** (a whole number from 1 to 1000) and press **Save limit**. It
   applies to the very next question.
4. As a student (in a second browser), ask something the app has no answer for, such as
   "Best pizza in Halifax?". Refresh the admin page: **Unanswered today** goes up and the question
   is listed, most asked first, with its student type and when it was last asked.
5. Add the missing content (for example a task), then press **Mark addressed**. Tick
   **Show addressed** to see addressed questions again.

Answered questions are not listed (their content already exists), and the page never shows who
asked. The page reads `GET /api/v1/admin/assistant/summary` and `GET /api/v1/admin/assistant/unanswered`
and saves with `PATCH /api/v1/admin/assistant/unanswered/{id}` and `PUT /api/v1/admin/assistant/limit`
(admins only).

**Places on tasks** (A2, #56). A place is an office (address, phone, hours, holiday closures) kept
in **Admin → Places**. Students see it through the tasks that use it:

1. In **Admin → Tasks**, open a task (for example "Open a bank account") and choose an office in
   **Place**. Press **Save**.
2. As a student, open the same task: **Where to go** shows that office with today's hours, and
   **Prepare my visit** appears.
3. Change the office's hours in **Admin → Places**. Every task that uses it shows the new hours.

The list offers active places only. A place that is turned off stays on the tasks that already use
it, marked "(turned off)", but can't be chosen for another task.

**Organisations and invites** (#114). In **Admin → Organisations**, an admin adds a partner
organisation and shares its invite link. A student who signs up through that link has an **Org**
badge with the organisation's name on their Profile.

## Run without Docker

```bash
cd backend                                    # API on http://localhost:8000
pip install -e ".[dev]" && cp .env.example .env   # DATABASE_URL: MariaDB 10.11 or DEVINT (VPN)
alembic upgrade head && uvicorn app.main:app --reload

cd frontend                                   # web app on http://localhost:5173 (proxies /api)
npm ci && npm run dev
```

## Course infrastructure

Both need the Dal network (on campus or the Dal VPN). Passwords are shared privately by the team
and never committed.

| Resource | Host | Use |
|---|---|---|
| MariaDB `CSCI5308_2_DEVINT` (user `CSCI5308_2_DEVINT_USER`) | `db-5308.cs.dal.ca:3306` | shared development / integration |
| MariaDB `CSCI5308_2_TEST` (user `CSCI5308_2_TEST_USER`) | `db-5308.cs.dal.ca:3306` | automated and integration tests |
| MariaDB `CSCI5308_2_PRODUCTION` (user `CSCI5308_2_PRODUCTION_USER`) | `db-5308.cs.dal.ca:3306` | the deployed app on the VM |
| VM (user `student`) | `csci5308-vm2.research.cs.dal.ca` | shared deployment |

Deploy a tagged release on the VM by following **[docs/deploy-vm.md](docs/deploy-vm.md)**: a
step-by-step runbook (checks, getting the release, the `.env` file, start, smoke test, updates and
troubleshooting). In short:

```bash
git clone https://git.cs.dal.ca/courses/2026-fall/csci-5308/group02.git && cd group02
git switch --detach v0.2.0                     # deploy tagged releases only
cp .env.example .env                           # fill in as described in docs/deploy-vm.md
docker compose -f docker-compose.vm.yml --profile mail-catcher up -d --build
```

The app is then served on port 80 of the VM. The API container runs `alembic upgrade head` and
loads the seed data on start. For the demo the VM uses the DEVINT database and the optional
Mailpit mail catcher (port 8025) for activation emails.

### Google sign-in in production

Continue with Google (#10) on the VM needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the
VM's root `.env` (never in the repo); `docker-compose.vm.yml` passes them to the API container.
Without them the button shows "Google sign-in isn't available right now" and email sign-in still
works.

**HTTPS is required.** Google accepts plain `http://` redirect URIs only for `localhost`, and the
VM is served over plain HTTP, so Google sign-in does not work there until the VM has a TLS
certificate (ask course staff / CS tech support; Let's Encrypt's HTTP check cannot reach a VM that
is only on the Dal network). Once HTTPS works:

1. Set these in the VM's `.env`:
   ```bash
   FRONTEND_URL=https://csci5308-vm2.research.cs.dal.ca
   CORS_ORIGINS=["https://csci5308-vm2.research.cs.dal.ca"]
   COOKIE_SECURE=true
   ```
2. In Google Cloud Console, add
   `https://csci5308-vm2.research.cs.dal.ca/api/v1/auth/google/callback` as an Authorized redirect
   URI on the OAuth client (one client can hold both the localhost and the VM URIs).
3. While the consent screen is in **Testing** mode, only the listed test users (up to 100) can sign
   in; add the demo accounts there, or publish the app (`openid email profile` are non-sensitive
   scopes).
4. Redeploy: `docker compose -f docker-compose.vm.yml up -d --build`.

The VM also needs outbound internet access, because the API exchanges the sign-in code with
Google directly.

## Contributing

We use GitFlow. No direct pushes to `main` or `develop`; everything goes through a merge request
whose pipeline passes (lint and test jobs for whichever of `backend/` and `frontend/` changed).

| Branch | From | Merges into |
|---|---|---|
| `feature/issue-NN/<slug>` | `develop` | `develop` |
| `bugfix/issue-NN/<slug>` | `develop` | `develop` |
| `release/<x.y.z>` | `develop` | `main` and `develop` |
| `hotfix/<x.y.z>` | `main` | `main` and `develop` |

- Branch names are enforced by a push hook: `feature/` or `bugfix/`, then `issue-` or `task-` and
  the two- or three-digit number (`feature/issue-02/project-setup`,
  `bugfix/issue-196/assistant-cost-decimal`).
- Releases and hotfixes bump `version` in `backend/pyproject.toml` and are tagged `vX.Y.Z` on `main`.
- Commit messages follow Conventional Commits and reference the GitLab issue,
  e.g. `feat(#16): add task library model`. The push hook accepts one line only, with a subject
  of at most 50 characters after the colon.
- Merge `develop` into your branch to catch up (never "Rebase source branch"). If `docs/tdd.md`
  conflicts, take `develop`'s copy and add your row back.

## Continuous integration

`.gitlab-ci.yml` runs on every push. Backend jobs run when `backend/` changes and frontend jobs
when `frontend/` changes (both when the CI file itself changes):

| Stage | Backend | Frontend |
|---|---|---|
| install | | `frontend-install`: `npm ci` |
| lint | `backend-lint`: `ruff check .`, `ruff format --check .` | `frontend-lint`: `npm run lint` |
| lint | `backend-code-quality` | `frontend-code-quality` |
| lint | `backend-smells` (DPy, below) | `frontend-smells` (below) |
| test | `backend-test`: `pytest` (JUnit report) with line coverage, [below](#test-coverage-203) | `frontend-test`: `npm test` (JUnit report) with line coverage via `npm run test:coverage`, [below](#test-coverage-203) |
| build | | `frontend-build`: `npm run build` |

**Code Quality (#161).** The two `*-code-quality` jobs upload GitLab `codequality` reports, which
show on the pipeline's Code Quality tab and in the merge request widget as new or fixed findings.
Besides the lint rules, they report complexity and size, so long or tangled code shows up before
review. They never fail the pipeline; the lint jobs stay the gate.

- Backend: `ruff check . --extend-select C90,PLR09 --exit-zero --output-format=gitlab`
  (McCabe complexity over 10; too many arguments, branches, returns or statements).
- Frontend: ESLint with `--format ./scripts/eslint-gitlab-formatter.js` and the smell rules of
  `frontend/eslint.smells.config.js` as warnings (#182, see
  [Frontend code smells](#frontend-code-smells)). ESLint 9 has no GitLab formatter of its own, so
  the formatter lives in `frontend/scripts/`.

To see the same findings locally: `python -m ruff check . --extend-select C90,PLR09` from
`backend/`, and from `frontend/`
`npx eslint . -c eslint.smells.config.js`.

GitLab's `Jobs/Code-Quality.gitlab-ci.yml` template was tried first. Docker-in-Docker works on the
course runner, but the Code Climate engine images the template pulls are no longer on Docker Hub,
and GitLab has deprecated the template in favour of running scanners directly, as above.

### Test coverage (#203)

Both test jobs measure line coverage and **fail if it drops below 75 %** (the course rubric asks
for more than 75 %). The percentage shows on the pipeline and the merge request, and the merge
request diff marks each changed line as covered or not (GitLab Cobertura `coverage_report`).

| | Measured on `develop` (4 Dec 2026) | Settings | Run locally |
|---|---|---|---|
| Backend | **98.55 %** of lines in `backend/app` (1539 tests) | `[tool.coverage]` in `backend/pyproject.toml` | from `backend/`: `pytest --cov` |
| Frontend | **98.36 %** of lines, 92.4 % of branches in `frontend/src` (1449 tests) | `test.coverage` in `frontend/vite.config.js` | from `frontend/`: `npm run test:coverage` |

- Plain `pytest` and `npm test` don't measure coverage, so they run as fast as before.
- Backend: `concurrency = ["greenlet", "thread"]` is required. SQLAlchemy's async session runs
  database calls in greenlets, and without it coverage loses track of a coroutine after its first
  `await` (it reports about 86 % instead of 98 %).
- Frontend: `src/main.jsx` (it only mounts the app) and the test files are left out. The coverage
  script allows 30 s per test instead of 15 s, because V8 coverage makes the slowest admin page
  tests about three times slower.
- Integration tests count toward these numbers: most backend tests call the API through the
  `client` fixture in `backend/tests/conftest.py` (real routing, services and database).

## Code smells (DPy)

Every pipeline that touches `backend/` runs **`backend-smells`** (#175). It analyses `backend/app`
with [DPy](https://www.designite-tools.com/products-dpy) (Designite for Python) for design and
implementation smells. The job is **report-only**: smells never fail it, and `allow_failure: true`
means even a broken run shows as a yellow warning, never a blocked merge.

- **Job log:** a count per category and smell type.
- **Merge request:** the smells appear in the Code Quality widget, next to the other Code Quality
  findings.
- **Artifacts:** `backend/dpy-out/`, DPy's full JSON reports (smells and metrics), kept for a week.

Run it locally: download DPy for your platform from <https://www.designite-tools.com/download>,
then from `backend/`:

```bash
DPy analyze -i app -o dpy-out                 # DPy.exe on Windows
python scripts/dpy_report.py dpy-out --codequality gl-dpy-code-quality.json --repo-root ..
```

**CI runs DPy 0.0.7, locally you'll likely have 1.8.0**, so the numbers differ:

| | CI (`backend-smells`) | Local download |
|---|---|---|
| Version | 0.0.7, from [Zenodo](https://zenodo.org/records/14283946) (CC BY 4.0) | 1.8.0, from designite-tools.com (trial licence; academic licence on request) |
| Architecture smells | not supported | yes |
| Why | 1.8.0's Linux build needs an x86-64-v3 CPU; the course runner stops it with "CPU ISA level is lower than required" | |

Use a local 1.8.0 run for the rubric's smell reports, because it's the only one with architecture
smells ([report](docs/smells/architecture-smells.md)). CI is there so reviewers see smells on every merge request. The job downloads the Zenodo
package once, checks it against `DPY_SHA256` in `.gitlab-ci.yml` and caches the binary (cache key
`dpy-0.0.7`). If the course runner later supports x86-64-v3, CI can move to 1.8.0: update the URL,
checksum, the unpack step and the cache key together.

### Smell reports (#176, #177, #178)

Measured locally with DPy 1.8.0 on `backend/app`. Each `.md` explains what was fixed and why the
rest is kept, with code examples; each `.csv` lists every instance with its status and
justification.

**Current state (7 Dec 2026, DPy 1.8.0 on `develop` `aa6d9ee` merged with !153).** The CSVs hold
one row for each smell this run reports, then the earlier 1.8.0 rows marked fixed. Rows from the
0.0.7 CI pass were removed, because the two versions count differently (0.0.7 uses a 100-character
limit and flags magic numbers, while 1.8.0 adds feature envy and architecture smells), so the same
smell could be listed twice. Each reported row kept the justification of the most recent earlier
row for the same smell and function, and every smell no longer reported has a fixed row with its
commit. Two long statements (`task_page.get_task_detail`, `emergency.get_emergency_info`) were
refactored so the response is built after the database reads (`69fdff1`). Each report's "Current
CSV (#202)" section has the details. Since then the fifth implementation pass (#177, below) fixed
all 8 empty catch blocks, so the implementation report went from 140 to 132.

| Report | Reported | Justified | Open | Earlier 1.8.0 rows marked fixed |
|---|---|---|---|---|
| [Architecture smells](docs/smells/architecture-smells.md#current-csv-202-7-dec-2026-rebuilt-from-one-dpy-180-run) ([CSV](docs/smells/architecture-smells.csv)) | 4 | 4 | 0 | 1 no longer reported |
| [Design smells](docs/smells/design-smells.md#current-csv-202-7-dec-2026-rebuilt-from-one-dpy-180-run) ([CSV](docs/smells/design-smells.csv)) | 95 | 95 (5 partly refactored) | 0 | 31 |
| [Implementation smells](docs/smells/implementation-smells.md#current-csv-202-7-dec-2026-rebuilt-from-one-dpy-180-run) ([CSV](docs/smells/implementation-smells.csv)) | 132 | 132 (2 partly refactored) | 0 | 86 (8 from the [empty catch block pass](docs/smells/implementation-smells.md#fifth-pass-177-empty-catch-blocks-7-dec-2026)) |

The passes before it, for the history of what was fixed:

**First pass (#176-#178, 24-25 Nov 2026), DPy 1.8.0.**

| Report | Before | After | Fixed | Justified |
|---|---|---|---|---|
| [Architecture smells](docs/smells/architecture-smells.md) ([CSV](docs/smells/architecture-smells.csv)) | 4 | 4 | 0 | 4 |
| [Design smells](docs/smells/design-smells.md) ([CSV](docs/smells/design-smells.csv)) | 65 | 65 | 1 (+5 refactored, still reported) | 60 |
| [Implementation smells](docs/smells/implementation-smells.md) ([CSV](docs/smells/implementation-smells.csv)) | 145 | 130 | 15 | 130 |

**Second pass (#202, 3 Dec 2026), DPy 0.0.7 in CI.** By December the local 1.8.0 download was
quarantined by Windows Defender, so the backend was measured again with the `backend-smells` job:
before on develop `452d8efb`, after on `e37d7eb`. Each report has a "Second pass" section; the
0.0.7 rows themselves are in the CSVs' git history (`git show 094c514:docs/smells/<report>.csv`).
The architecture report adds a manual review, because 0.0.7 has no architecture analysis.

| Category (0.0.7) | Before | After | Fixed | Justified |
|---|---|---|---|---|
| [Design](docs/smells/design-smells.md#second-pass-202-dpy-007-in-ci-3-dec-2026) | 73 | 63 | 12 | 63 |
| [Implementation](docs/smells/implementation-smells.md#second-pass-202-dpy-007-in-ci-3-dec-2026) | 303 | 248 | 65 | 248 |
| [Architecture (manual)](docs/smells/architecture-smells.md#second-pass-202-3-dec-2026-manual-review) | 2 layering + 1 duplication | 0 | 3 | |

What changed:
- All 59 magic numbers are gone (HTTP statuses as `fastapi.status` names, and the other numbers
  named).
- All 5 complex methods were split.
- The error and schema hierarchies that weren't real IS-A relationships were replaced with their
  own types and composition.
- The admin report queue got its own module.
- Admin schools and organisations now go through services.

**Third pass (#177, 4 Dec 2026), DPy 1.8.0 locally.** The 1.8.0 trial ran again on `develop`
`e57c00d`. It reported 197 long statements; 53 were fixed by naming query conditions and moving
queries copied across services into one helper (`services/editors.py`,
`services/email_tokens.py`, `sessions.revoke_all_sessions`), with DPy rerun after every commit.
The other 144 are docstrings, responses built field by field, constant tables, cookie settings
and similar, each justified in the CSV
([details](docs/smells/implementation-smells.md#third-pass-177-dpy-180-long-statements-4-dec-2026)).

| Category (1.8.0) | Before | After | Fixed | Justified |
|---|---|---|---|---|
| [Implementation: Long statement](docs/smells/implementation-smells.md#third-pass-177-dpy-180-long-statements-4-dec-2026) | 197 | 144 | 53 | 144 |

**Fourth pass (#177, 7 Dec 2026), DPy 1.8.0 locally.** Admin responses are filled from the saved
row by `editors.admin_view`, every cookie takes its flags from `cookie_flags()`, and the #199
docstrings became one line, test-first, with every admin response unchanged
([details](docs/smells/implementation-smells.md#fourth-pass-177-long-statements-again-7-dec-2026)).

| Category (1.8.0) | Before | After | Fixed | Justified |
|---|---|---|---|---|
| [Implementation: Long statement](docs/smells/implementation-smells.md#fourth-pass-177-long-statements-again-7-dec-2026) | 147 | 132 | 15 | 132 |

**Fourth pass (#176, 5 Dec 2026), DPy 1.8.0 locally: Feature envy.** The 36 instances not yet in
the CSV were triaged and the clear ones fixed, test-first: shared `DialablePhone` / `HttpsUrl`
field types, `slugs.unique_slug`, guide rules in `guide_flow`, and `url_tokens.new_token` for every
link token. Moves that only made DPy flag another function were reverted
([details](docs/smells/design-smells.md#fourth-pass-176-5-dec-2026-feature-envy)).

| Category (1.8.0) | Before | After | Fixed | Justified |
|---|---|---|---|---|
| [Design: Feature envy](docs/smells/design-smells.md#fourth-pass-176-5-dec-2026-feature-envy) | 61 | 53 | 8 | 53 |

**Fifth pass (#176, 7 Dec 2026), DPy 1.8.0 locally: Multifaceted abstraction.** The sign-up,
Forgot password and Reset password forms share `NormalisedEmail` / `NewPassword` types, and each
admin route module (and onboarding) maps its errors once in `_http_errors()`, test-first, with
every error answer unchanged ([details](docs/smells/design-smells.md#fifth-pass-176-7-dec-2026-multifaceted-abstraction)).

| Category (1.8.0) | Before | After | Fixed | Justified |
|---|---|---|---|---|
| [Design: Multifaceted abstraction](docs/smells/design-smells.md#fifth-pass-176-7-dec-2026-multifaceted-abstraction) | 15 | 9 | 6 | 9 |
| Design: Feature envy (side effect) | 53 | 45 | 8 | 44, plus 1 from #199 (`canned_answers`) not yet triaged |

**Sixth pass (#176, 7 Dec 2026), DPy 1.8.0 locally: Broken hierarchy.** The four Google sign-in
error subclasses only changed the code sent back to the web app, so one `GoogleSignInError(code)`
replaces them, test-first, with every redirect unchanged
([details](docs/smells/design-smells.md#sixth-pass-176-7-dec-2026-broken-hierarchy)).

| Category (1.8.0) | Before | After | Fixed | Justified |
|---|---|---|---|---|
| [Design: Broken hierarchy](docs/smells/design-smells.md#sixth-pass-176-7-dec-2026-broken-hierarchy) | 43 | 39 | 4 | 39 |

**Seventh pass (#177, 7 Dec 2026), DPy 1.8.0 locally: Broken and wide hierarchy.** Adding and
editing a personal task share one `PersonalTaskIn` instead of an empty subclass, test-first, with
the request bodies unchanged. The other 38, and the wide hierarchy of `Base`, are how SQLAlchemy
and Pydantic are meant to be used
([details](docs/smells/design-smells.md#seventh-pass-177-7-dec-2026-broken-and-wide-hierarchy)).

| Category (1.8.0) | Before | After | Fixed | Justified |
|---|---|---|---|---|
| [Design: Broken hierarchy](docs/smells/design-smells.md#seventh-pass-177-7-dec-2026-broken-and-wide-hierarchy) | 39 | 38 | 1 | 38 |
| [Design: Wide hierarchy](docs/smells/design-smells.md#seventh-pass-177-7-dec-2026-broken-and-wide-hierarchy) | 1 | 1 | 0 | 1 |

**Fifth implementation pass (#177, 7 Dec 2026), DPy 1.8.0 locally: Empty catch block.** DPy calls
an `except` whose only statement is a `return` empty. The password, token, Google flow and address
fallbacks now use `contextlib.suppress(...)`, the assistant asks
`checklist.checklist_if_onboarded()` instead of catching `OnboardingIncomplete`, `add_years`
clamps the day instead of catching 29 February, and Continue with Google checks it is set up
before starting. This was done test-first, with every fallback unchanged
([details](docs/smells/implementation-smells.md#fifth-pass-177-empty-catch-blocks-7-dec-2026)).

| Category (1.8.0) | Before | After | Fixed | Justified |
|---|---|---|---|---|
| [Implementation: Empty catch block](docs/smells/implementation-smells.md#fifth-pass-177-empty-catch-blocks-7-dec-2026) | 8 | 0 | 8 | 0 |

## Frontend code smells

There is no DPy for JavaScript, so `frontend/src` is checked by three npm tools (#182). They are
dev dependencies, so `npm ci` in `frontend/` installs them:

| Tool | Config | Finds |
|---|---|---|
| [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) 18 | `frontend/.dependency-cruiser.cjs` | Architecture: imports that break the layering, folder cycles, folder stability, oversized folders, hub modules, orphans |
| ESLint 9 + [eslint-plugin-sonarjs](https://github.com/SonarSource/SonarJS) 4 | `frontend/eslint.smells.config.js` | Implementation smells and oversized modules |
| [jscpd](https://github.com/kucherenko/jscpd) 5 | `frontend/.jscpd.json` | Copy-pasted code |

`frontend/scripts/smell-report.js` gives each finding DPy's smell name, so the frontend and backend
reports read the same way. Tests and test helpers (`*.test.*`, `src/test/`) are left out.

| Category | Smell | Rule and threshold |
|---|---|---|
| Architecture | Layer violation | Screens import `src/api/index.js`, never a `mock*`/`http*` API directly; `api/` never imports `pages/`, `components/` or `hooks/`; `components/` never imports `pages/`; `utils/`, `validation/` and `data/` import no screens, API or session |
| Architecture | Cyclic dependency | Two folders that import each other |
| Architecture | Unstable dependency | A folder depends on a less stable one (instability = efferent / (afferent + efferent)) |
| Architecture | God component | A folder with more than 30 modules (DPy: more than 30 classes) |
| Design | Insufficient modularization | A file over 300 lines (not counting blanks and comments) |
| Design | Duplicate abstraction | A copied block of 6+ lines / 70+ tokens (jscpd), or two identical functions |
| Design | Hub-like modularization | A module used by 10+ modules that uses 10+ of ours |
| Design | Cyclic-dependent modularization / Unutilized abstraction | A module in an import cycle / that nothing imports |
| Implementation | Complex method | Cyclomatic complexity over 6 (as in the backend) |
| Implementation | Long method | A function over 100 lines |
| Implementation | Long parameter list | More than 4 parameters |
| Implementation | Long statement | A line over 120 characters |
| Implementation | Magic number | A number other than -1, 0, 1, 2 that isn't a named constant |
| Implementation | Complex conditional | An expression with more than 3 `&&`/`\|\|`/`?:` |
| Implementation | Deep nesting, Empty block, Missing default, Long identifier | `max-depth` 4, `no-empty`, `default-case`, names over 30 characters |

Run it from `frontend/`:

```bash
npm run smells        # scan, print a count per smell, write the CSVs to frontend/smells-out/
npm run smells:docs   # the same, but update docs/smells/frontend-*-smells.csv
```

`smells:docs` keeps the `status` and `justification` already in the CSVs: a smell is matched by its
kind, file and function, so it keeps its triage when its line moves. Before committing frontend
code, run `npm run smells` on your branch and on `develop` and compare.

**CI.** `frontend-code-quality` reports the ESLint smells and `frontend-smells` (report-only,
`allow_failure: true`, like `backend-smells`) the architecture and copy-paste ones, both in the
merge request's Code Quality widget. `frontend-smells` also prints the counts in its log and keeps
the scan and the CSVs as artifacts for a week.

### Frontend smell reports (#182)

Baseline on `develop` (30 Nov 2026), then fixed or justified one by one (#179–#181), as the backend
reports are. A fixed smell stays in its CSV as `fixed (<commit>)` with what changed; `smells:docs`
only writes the smells it still finds, so add those rows back by hand after running it. Each
report's page explains how it was measured, what was fixed (with commits and code examples) and
why the rest is justified, as the backend pages do.

| Report | Smells | Breakdown |
|---|---|---|
| [Architecture](docs/smells/frontend-architecture-smells.md) ([CSV](docs/smells/frontend-architecture-smells.csv)) | 18 (18 fixed) | Layer violation 9, God component 3, Cyclic dependency 1, Unstable dependency 5, all fixed (#181). The report also has each folder's coupling (Ca, Ce, instability) |
| [Design](docs/smells/frontend-design-smells.md) ([CSV](docs/smells/frontend-design-smells.csv)) | 36 (34 fixed, 2 justified) | Duplicate abstraction 27 and Insufficient modularization 7, all fixed (#179, #180); Hub-like modularization 2, justified (the mock/real switches `src/api/index.js` and `src/admin-api/index.js`) |
| [Implementation](docs/smells/frontend-implementation-smells.md) ([CSV](docs/smells/frontend-implementation-smells.csv)) | 426 (423 fixed, 3 justified) | Magic number 264 (2 justified), Complex method 97 (1 justified), Long statement 32, Long method 28, Complex conditional 4, Long parameter list 1; the rest fixed (#179, #180) |

## Design principles

### Frontend (#198)

**[docs/design-principles-frontend.md](docs/design-principles-frontend.md)** explains how
`frontend/src` follows SOLID, cohesion and coupling, the package coupling principles and the four
object-oriented principles, with metric values and code examples for each:

| Principle | How | Metric |
|---|---|---|
| Single responsibility | Screens lay out sections; hooks hold state and calls; one fetch wrapper (`api/request.js`) | Function length mean 8.5 lines, module mean 81; 0 % duplication |
| Open/closed | New client = new file + one line in `api/index.js`; validation as rule tables | Cyclomatic complexity mean 1.95, 1 of 2,034 functions over 6 |
| Liskov substitution | Every mock client has every call of its real `http*` client | 18 client pairs, 0 calls missing |
| Interface segregation | 9 student and 10 admin clients instead of one API object | Mean 1.3 parameters (functions that take any), max 4 |
| Dependency inversion | Screens use `api/index.js` / `admin-api/index.js`, never a mock or http file (enforced by dependency-cruiser) | 0 layer violations, 0 module cycles |
| Cohesion / coupling | Feature folders; dependencies point towards stable folders (ADP, SDP) | Folder instability from 0.00 (`utils`) to 0.85 (`pages`); 0 cycles; max 30 modules per folder |
| Coupling types | Mostly data coupling; stamp coupling of `task` inside the task page; one control flag (`AppLayout variant`); no content coupling | One common-coupling instance (mock auth storage keys), listed as a trade-off |
| Stable abstractions | Stable folders are pure functions extended by new modules; the mock/real call signatures are the abstraction | `utils` (I = 0.00): 8 files added, 3 edited in a month vs 124 commits to `pages` |
| Abstraction, encapsulation, modularization, hierarchy | Hooks and `request.js` hide state and transport; feature folders; `ApiError extends Error` is the one substitutable hierarchy, composition elsewhere | See the document's table |

LCOM does not apply to the frontend (no classes besides `ApiError`); the document says what is
measured instead.

### Backend (#199)

**[docs/design-principles-backend.md](docs/design-principles-backend.md)** explains how
`backend/app` follows SOLID, cohesion (LCOM) and coupling, the package coupling principles and the
four object-oriented principles, with metric values and code examples for each:

| Principle | How | Metric |
|---|---|---|
| Single responsibility | Thin handlers map domain errors to status codes; rules live in services; #199 split the starter answers out of the ask flow and `core/security.py` into passwords, URL tokens and JWTs | 0 services import FastAPI, 0 queries in handlers; function length mean 7.9 lines |
| Open/closed | `CannedAnswerer(otherwise=...)` wraps any `Answerer`; new providers are new classes | Cyclomatic complexity mean 1.76, none over 10 |
| Liskov substitution | Tests swap email, answerer, address search and DB through `dependency_overrides`; `GoogleSignInError` subclasses handled as the base | 4 overrides, routes unchanged |
| Interface segregation | One-method `Protocol`s; `OptionalUser` / `CurrentUser` / `VerifiedUser` / `AdminUser` | 4 protocols, 1 method each |
| Dependency inversion | Services depend on `EmailSender`, `Answerer`, `AddressSearch`, `ChatModel`; factories pick the implementation | 4 of 87 service types abstract (A = 0.05) |
| Cohesion | LCOM4 per class and module | Every behaviour class LCOM4 1; 57 of 76 modules 1 (mean 1.41) |
| Coupling (ADP, SDP, SAP) | `core` ← `models` ← `schemas` ← `services` ← `api` | 0 package cycles; instability 0.00 (`core`) to 0.98 (`api`); `core`/`models`/`schemas` in the zone of pain, justified |
| Coupling types | Data coupling throughout; outside systems behind one module each; no common or content coupling | 0 `global` statements; stamp coupling to `Settings` in two factories, justified |

Reproduce with `python scripts/design_metrics.py .` from `backend/`.

## Test-driven development

New behaviour is written test-first: the failing test is committed on its own (`test(#NN): ...`),
then the code that makes it pass (`feat(#NN): ...`). **The red and green commit hashes for every
cycle are listed in [docs/tdd.md](docs/tdd.md)**, one row per merge request: issue, behaviour,
red commit, green commit, refactor commit (or `n/a`) and author. Add your row when your MR merges.
A single-commit bug fix may have `n/a` in the red column.

As of #206 (plus !159 and #163) the log has 217 rows: 102 red → green cycles, 45 with the tests
committed alongside the code (`n/a`) and 70 refactor-only rows. So about 69 % of the changes that add or
change behaviour were test-first ([breakdown](docs/tdd.md#cycles)).

### Integration tests

Most of our tests are integration tests: they exercise several layers together instead of one
function in isolation. Every backend route is called by at least one of them.

| Kind | Where | What runs for real | Count |
|---|---|---|---|
| Backend API tests | `backend/tests/test_*.py` that use the `client`, `signed_in`, `admin_client` or `student` fixtures ([conftest.py](backend/tests/conftest.py)) | HTTP request → FastAPI routing → auth cookies and the verified-user / admin checks → services → SQLAlchemy → a fresh database for each test | 580 of 914 test functions (more cases once parametrized) |
| Migration chain | [test_migrations.py](backend/tests/test_migrations.py) | Every Alembic migration upgraded and rolled back on a real database, plus the MariaDB DDL rendered offline | 1 file |
| Frontend flows | `frontend/src/**/*.test.jsx` that render the app or a page with the router and the mock API | Pages, routing, the auth context, hooks and API clients together, driven like a user with Testing Library | 43 files |
| Frontend API clients | `frontend/src/api/http*.test.js`, `frontend/src/admin-api/http*.test.js` | Each client against its endpoint contract: method, URL, body and status-code handling | 18 files |

Unit tests cover the pure rules underneath, e.g. [test_checklist_rules.py](backend/tests/test_checklist_rules.py)
(visibility, due dates, locks) and [test_guide_flow.py](backend/tests/test_guide_flow.py) (guide branching).

**Examples**

- **Sign-in lockout** ([test_auth_login.py](backend/tests/test_auth_login.py)): `test_nine_failures_do_not_lock_out`
  and `test_eleventh_failed_attempt_in_15_minutes_is_locked_out` test the 10-failures border through
  `POST /api/v1/auth/login`, and `test_lockout_ends_after_15_minutes` ages the stored login attempts
  to check that the lockout ends.
- **Prerequisite locks** ([test_checklist_api.py](backend/tests/test_checklist_api.py)):
  `test_bank_account_is_locked_until_sin_is_finished` loads the seeded task library, onboards an
  international student and checks `GET /api/v1/checklist` names SIN as the blocker;
  `test_hidden_prerequisite_never_locks` checks that a prerequisite the student can't see never locks.
- **Guide branching and unlocks** ([test_guides_api.py](backend/tests/test_guides_api.py)):
  `test_will_not_finish_without_a_study_permit` shows the server refuses (409) to finish the SIN guide
  on the "no study permit" branch; `test_finishing_marks_sin_applied_and_unlocks_what_waits_on_it`
  finishes it and checks SIN becomes Applied and Bank account and File taxes come back as unlocked.
- **Migrations** ([test_migrations.py](backend/tests/test_migrations.py)): `test_migrations_roll_back_and_reapply`
  runs the chain up, down and up again; `test_mysql_downgrade_never_drops_an_index_a_foreign_key_needs`
  guards a MariaDB-only failure (#152).
- **Sign-up to onboarding in the browser** ([CheckEmailPage.test.jsx](frontend/src/pages/CheckEmailPage.test.jsx)):
  `has no way past it until the activation link is opened` and
  `notices the link was opened in another tab when the student comes back` render the whole app,
  sign up, open the verification link and land on the first onboarding screen.

**Running them**

| | Command |
|---|---|
| Backend (from `backend/`) | `pytest` runs unit and integration tests together; `pytest tests/test_checklist_api.py` runs one area |
| Frontend (from `frontend/`) | `npm test`; `npx vitest run src/pages/CheckEmailPage.test.jsx` runs one file |

The tests use in-memory SQLite, so CI needs no database service. Code that only works on MariaDB is
kept out of the code paths under test (see the coding conventions in [CLAUDE.md](CLAUDE.md)), and
the migration tests render the MariaDB DDL to catch dialect problems.

### Test best practices (#205)

We avoid the test smells from the Unit Testing lecture: each test checks one behaviour, sets up
its own data, never waits on the real clock or the network, and gives the same result every run.
The numbers below were measured on `develop` on 4 Dec 2026 (backend: 914 test functions, 1539
cases once parametrized; frontend: 110 test files, 1449 tests).

| Practice | How we follow it | Evidence |
|---|---|---|
| No shared state | Every backend test gets a **fresh in-memory database** (`session_factory` in [conftest.py](backend/tests/conftest.py)). The frontend resets the mock API, `localStorage`, `sessionStorage`, timers and mocks after every test ([src/test/setup.js](frontend/src/test/setup.js)) | Any test file passes when run on its own |
| No sleepy tests, no wall clock | Backend tests move time by **ageing stored rows** (`age_tokens`, `age_login_attempts` in [helpers.py](backend/tests/helpers.py)) or passing `today=` / `now=` to the rule under test. Frontend tests use Vitest **fake timers** | 0 `time.sleep` or real waits. The one `asyncio.sleep(60)` is a fake slow model that the test cuts off after 0.05 s |
| No real network or email | Emails go to an in-memory `Outbox` fixture; Google, OpenRouter and address search are replaced with `httpx.MockTransport` or `monkeypatch`; frontend client tests stub `fetch` | CI needs no database, mail server or API keys |
| No duplicate tests | Cases that differ only in their data are **parametrized** instead of copied | 163 `@pytest.mark.parametrize` (backend), 88 `it.each` / `describe.each` (frontend). jscpd finds **0 clones** of 10+ lines across the frontend test files |
| Every test asserts something | Each test ends in an `assert`, `pytest.raises` or `expect` | 0 of 914 backend tests without an assertion |
| Nothing switched off | No skipped, `xfail`, `.only`, `print` or `console.log` tests | 0 of each in both suites |
| Border conditions | Limits are tested on both sides | See the examples below and [Integration tests](#integration-tests) |
| Descriptive names | A test's name is the behaviour it checks | `test_nine_failures_do_not_lock_out`, `it('forgets failures older than 15 minutes')` |

**Examples**

A border condition as one parametrized test, instead of three copies
([test_task_feedback.py](backend/tests/test_task_feedback.py)):

```python
@pytest.mark.parametrize(("length", "status"), [(499, 200), (500, 200), (501, 422)])
async def test_comment_is_at_most_500_characters(
    student: AsyncClient, db: AsyncSession, length: int, status: int
) -> None:
    response = await answer(student, await task_id(db), is_helpful=True, comment="a" * length)

    assert response.status_code == status
```

Time is injected, so the test gives the same result on any day
([test_onboarding.py](backend/tests/test_onboarding.py)):

```python
def test_arrival_range_bounds_are_exclusive() -> None:
    today = date(2026, 10, 21)

    assert is_arrival_in_range(date(2027, 10, 20), today)
    assert not is_arrival_in_range(date(2027, 10, 21), today)
```

Moving time without waiting: stored tokens are aged instead of sleeping for 24 hours
([helpers.py](backend/tests/helpers.py)), and the frontend advances fake timers
([mockAuthApi.test.js](frontend/src/api/mockAuthApi.test.js)):

```python
async def age_tokens(db: AsyncSession, by: timedelta) -> None:
    """Move every verification token back in time, as if it was sent `by` ago."""
    for record in await db.scalars(select(EmailToken)):
        record.created_at -= by
        record.expires_at -= by
    await db.commit()
```

```js
it('forgets failures older than 15 minutes', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const attempt = () => logIn({ email: SEEDED_EMAIL, password: 'wrong1234', rememberMe: false });

  for (let i = 0; i < 9; i += 1) await attempt().catch(() => {});
  vi.advanceTimersByTime(16 * 60 * 1000);

  await expect(attempt()).rejects.toMatchObject({ status: 401 });
});
```

**Known minor smells, kept on purpose**

- The "401 when signed out / 403 for a student" access checks are repeated in six admin test
  files. Each file checks its own route list, so a failure names the admin area it belongs to.
- 14 backend tests loop over seeded rows (e.g. every seeded consulate has complete details). The
  loop is the check itself, so splitting it would mean one test per row of seed data.
- 10 auth tests have 8 to 11 asserts, because one sign-in sets the cookie, the user row and the
  email together, and checking them apart would repeat the same sign-in.
- Flakiness: CI is the reference run. On a slow machine (our OneDrive checkout) the slowest admin
  page tests can pass the 15 s limit under coverage, so `npm run test:coverage` allows 30 s, and
  each of those files passes when run alone.

**Check it yourself**

| Check | Command |
|---|---|
| Sleeps, skips, `.only` and prints | from the repo root: `grep -rnE "time\.sleep\|mark\.skip\|xfail\|^\s*print\(" backend/tests` and `grep -rnE "\.only\(\|\.skip\(\|console\.log" frontend/src --include=*.test.js --include=*.test.jsx` |
| Parametrized tests | `grep -rc "pytest.mark.parametrize" backend/tests` and `grep -rcE "(it\|describe)\.each" frontend/src` |
| Duplicated frontend test code | copy the `*.test.js(x)` files to an empty folder and run `npx jscpd <folder> --min-lines 10 --min-tokens 80` (the project's `.jscpd.json` leaves test files out) |
| Order independence | from `backend/`: `pytest tests/test_auth_login.py` (any file passes alone) |
