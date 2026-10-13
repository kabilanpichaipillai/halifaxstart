# HfxStart Backend — AI Collaborator Context

> Shared context for AI coding assistants used by the team. It condenses the PRD
> (Edition 1, 11 Oct 2026, Group 2 dev team for Group 6 client) and the Technical Spec v1.0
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

- Python 3.11+, FastAPI (async), PostgreSQL 16 + `pgvector`, SQLAlchemy 2.0 async (`asyncpg`),
  Alembic, Pydantic v2 + `pydantic-settings`, pytest + pytest-asyncio + httpx, ruff.
- Packaging: PEP 621 `pyproject.toml` (hatchling); install with `pip install -e ".[dev]"` (uv also works).
- Clients (separate team): React student web app (mobile-first, 360 px, offline Service Worker for
  Emergency page) and a separate web admin console. They consume our OpenAPI schema via codegen,
  so every route needs explicit request/response models.
- Backend tiers: core API services; background scheduler/workers (reminders, digests); knowledge
  engine (embeddings + retrieval for the grounded assistant).
- GitLab: `https://git.cs.dal.ca/courses/2026-fall/csci-5308/group02.git`. CI (`.gitlab-ci.yml`)
  runs `lint` (ruff check + format check) and `test` (pytest).

## 3. Repository layout

```text
app/
  main.py        create_app(): CORS + api_router
  core/          config.py (Settings, get_settings, tz), db.py (async engine, get_db)
  models/        SQLAlchemy models; base.py has Base with constraint naming convention
  schemas/       Pydantic schemas
  api/v1/        thin route handlers, mounted under /api/v1
  services/      business logic (checklist engine, DAG, deadlines, notifications)
  seed/          seed JSON + idempotent loaders (upsert on natural key, e.g. slug)
alembic/         async env.py, reads DATABASE_URL from settings
tests/           conftest.py provides an httpx AsyncClient `client` fixture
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

**Release flow**
1. `git switch develop && git pull && git switch -c release/0.2.0`
2. Bump `version` in `pyproject.toml`; only stabilisation fixes after this.
3. MR `release/0.2.0` → `main`; after merge, tag on `main`: `git tag -a v0.2.0 -m "Release 0.2.0"`
   and `git push origin v0.2.0`.
4. MR `release/0.2.0` → `develop` (or merge `main` back into `develop`) so fixes are not lost.
5. Delete the release branch.

**Hotfix flow**
1. `git switch main && git pull && git switch -c hotfix/0.2.1`
2. Fix + bump the patch version in `pyproject.toml`.
3. MR → `main`, tag `v0.2.1`; then MR → `develop` (or into the current `release/*` if one is open).
4. Delete the hotfix branch.

**Rules**
- Versions follow SemVer; tags are `vX.Y.Z` on `main` only. The single version source is
  `pyproject.toml` (`/api/v1/health` reports it).
- Merges into `main`/`develop` are via MR with merge commits (no squash of release/hotfix branches,
  so history matches between `main` and `develop`). Delete source branches after merge.
- Only `release/*` and `hotfix/*` may target `main`. Features/bugfixes always target `develop`.
- Every MR must pass the `lint` and `test` pipeline stages and get one reviewer approval.
- Conventional Commits referencing the GitLab issue: `feat(#16): add task library model`,
  `fix(#22): …`, `chore(release): 0.2.0`, `docs:`, `test:`, `refactor:`, `ci:`.
- Rebase your feature branch on `develop` before opening the MR if it has fallen behind; never
  rewrite history on `main`, `develop`, `release/*` or `hotfix/*`.
- Never commit `.env`, secrets, or the PRD/TechSpec documents.

## 4a. Local environment notes

- One dev machine is Windows (Git Bash + PowerShell); repo lives under OneDrive. `core.autocrlf` converts
  line endings, so expect LF→CRLF warnings; files are stored as LF in the repo.
- Python 3.14 locally; CI and Docker use 3.12. Keep code compatible with 3.11+ (ruff `target-version = py311`).
- Docker is not installed locally yet; Postgres via `docker compose up -d db` needs Docker Desktop,
  or point `DATABASE_URL` at another Postgres 16 + pgvector instance.
- `tzdata` is a dependency because Windows has no system tz database for `ZoneInfo("America/Halifax")`.
- Pre-commit check: `ruff check . && ruff format --check . && pytest`.

## 5. Stage / feature map (GitLab issue numbers)

| Stage | Features | Stories |
|---|---|---|
| 0 Foundations | F0.1 project setup, F0.2 design, F0.3 minutes | #2, #3, #11, #12, #65, #68 |
| 1 Auth | F1.1 sign-up + verify, F1.2 sign-in/out, F1.3 reset, F1.4 Google | #4 (parent), #5, #6, #7, #9, #10 (#8 removed) |
| 2 Onboarding & profile | F2.1 quiz, F2.2 profile/redo, F2.3 optional address | #13, #14, #15 |
| 3 Checklist | F3.1 task library, F3.2 home, F3.3 task detail, F3.4 filtering, F3.5 dependencies, F3.6 status/personal tasks, F3.7 deadlines | #16–#22 |
| 4 Guides & visits | F4.1 guide engine, F4.2 SIN guide, F4.3 visit pack | #23, #24, #55 |
| 5 Assistant | F5.1 Ask tab, F5.2 answers/guardrails, F5.3 retrieval, F5.4 knowledge sync, F5.5 daily limit | #57, #47, #46, #45, #52 |
| 6 Notifications | F6.1 7/3/1-day reminders, F6.2 next-step, F6.3 weekly summary + settings | #60, #61, #62 |
| 7 Safety | F7.1 emergency page, F7.2 consulate row | #63, #64 |
| 8 Trust | F8.1 was-this-helpful, F8.2 report a problem | #59, #48 |
| 9 Admin | A1 tasks (#58), A2 places (#56), A3 schools & orgs (#50), A4 consulates (#64), A5 report queue (#48), A6 feedback ranking (#49), A7 assistant monitor (#52); gaps with no story: A8 admin access/roles, A9 guide step editor, A10 emergency contacts, A11 app settings | |

**Build order (proposal):** Wave 0 foundations → Wave 1 auth, onboarding, full checklist with
seeded tasks/schools → Wave 2 Google, address, guides, visit pack, emergency/consulates (seeded) →
Wave 3 notifications, feedback/report capture, admin RBAC + A1–A4, A9–A11 → Wave 4 assistant
(F5.x) and A5–A7. Student features are built against **seed data first**; admin screens follow.

## 6. Data model (TechSpec §3)

- **User:** id UUID, email (lowercase, unique), password_hash, is_verified, role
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
unverified users can use the app but get no reminder emails. Sign-in: one generic error for any
bad credentials; 10 failures in 15 min → 15-min lockout ("Too many attempts"). "Remember me" =
30-day refresh token; unticked = session ends with the browser. Reset link: 1 h, single use.
Google sign-in links to an existing account after email verification. Admins are seeded by the
team, single admin role, `/admin/*` refuses non-admins.

**Onboarding/profile (F2):** five questions (school, program?, arrival date — future allowed,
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
- Every new route or service gets pytest coverage. Run `ruff check . && ruff format --check . && pytest`
  before committing.
- Reference GitLab issue numbers in commit messages (and in comments where it explains a rule).

## 10. Open questions for Group 6 (defaults in use until answered)

Q4 admin roles (default: seeded, single role) · Q5 bus-pass rule (task school list) · Q6 org
member powers (badge only) · Q10 offices only in Places (yes) · Q11 add study permit / file taxes,
drop address prerequisite (yes) · Q12 typical wait on Place (yes) · Q13 content owners and the
15 consulate countries (unknown) · Q15 nearest office (maps link) · Q16 assistant provider and
cost cap (unknown) · Q17 email only, Halifax time (yes) · Q19 account deletion (later).
