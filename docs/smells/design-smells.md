# Design smells (#176)

What DPy reports as design smells in `backend/app`, what we fixed, and why we keep the rest. The
row-by-row list, with a justification for every instance, is
[design-smells.csv](design-smells.csv).

## How it was measured

[DPy](https://www.designite-tools.com/products-dpy) 1.8.0 (Designite for Python), run locally from
`backend/` on 24 Nov 2026:

```bash
DPy analyze -i app -o dpy-out        # DPy.exe on Windows
```

We use 1.8.0 locally because it detects more design smells (feature envy, encapsulation) than the
0.0.7 build CI runs (see the README, "Code smells (DPy)"). CI's numbers are therefore different.

## Summary

| Design smell | Before | After | Fixed | Refactored, still reported | Justified |
|---|---|---|---|---|---|
| Deficient encapsulation | 1 | 0 | 1 | | |
| Feature envy | 24 | 25 | | 5 | 20 |
| Multifaceted abstraction | 9 | 9 | | | 9 |
| Broken modularization | 1 | 1 | | | 1 |
| Wide hierarchy | 1 | 1 | | | 1 |
| Broken hierarchy | 29 | 29 | | | 29 |
| **Total** | **65** | **65** | **1** | **5** | **60** |

Feature envy went from 24 to 25 because moving the cookie helpers (below) moved two instances and
made DPy flag one more caller. DPy's feature envy check flags any function that uses more names
from other modules than from its own module. In a layered design, handlers and services do that
on purpose, so moving code mostly moves the smell.

## What was fixed

### Deficient encapsulation: admin sign-in used a private helper (`460ea5a`)

`api/v1/admin.py` imported `_set_session_cookies` from `api/v1/auth.py`. The leading underscore
marks it private to `auth.py`, so one route module depended on another's internals. The cookie
helpers and their paths moved to a new module, `app/api/session_cookies.py`, as public functions
that both sign-in routes use.

```python
# before: api/v1/admin.py
from app.api.v1.auth import (
    INVALID_CREDENTIALS,
    TOO_MANY_ATTEMPTS,
    DbSession,
    _set_session_cookies,
)
...
    return _set_session_cookies(response, session)

# after
from app.api.session_cookies import set_session_cookies
from app.api.v1.auth import INVALID_CREDENTIALS, TOO_MANY_ATTEMPTS, DbSession
...
    return set_session_cookies(response, session)
```

No behaviour changed: all tests passed unchanged.

## What was refactored but is still reported

### Link validity rules moved onto the models (`1477465`)

Email verification (#6), password reset (#9) and organisation invites (#114) each decided "can this
link still be used?" by reading the model's columns themselves, in three copies of the same
condition. The rule now lives once on the model, and the services ask it:

```python
# before: services/auth.py, services/password_reset.py, services/organisations.py
if record is None or record.used_at is not None or record.expires_at <= now:
if invite is None or invite.accepted_at is not None or invite.expires_at <= utcnow():

# after: models/email_token.py (OrganisationInvite has the same rule with accepted_at)
def is_usable(self, now: datetime) -> bool:
    """A link works once, and only before it expires (verification #6, reset #9)."""
    return self.used_at is None and self.expires_at > now

# services
if record is None or not record.is_usable(now):
```

`tests/test_token_rules.py` covers the border cases: a link expiring in one second, exactly now and
one second ago, and an already used or accepted link.

DPy still flags the five service functions (`verify_email`, `issue_verification_token`,
`request_password_reset`, `_usable_token`, `get_usable_invite`), because they still build database
queries and hash tokens, which is the service layer's job.

## Why the rest is justified

### Framework inheritance: Broken hierarchy (29) and Wide hierarchy (1)

DPy questions whether a subclass really "is a" its parent. In every case here the inheritance is
how the framework is meant to be used:

- **SQLAlchemy models (17):** every table class subclasses the shared declarative `Base`
  (`class Consulate(Base)`). That is how the ORM maps tables, and the 17 subclasses of `Base` are
  the "wide hierarchy": one per table, under one metadata, so Alembic sees a single schema.
- **Pydantic schemas (7):** a schema extends another to reuse its fields and validators, e.g.
  `class TaskCreate(TaskIn)` adds only the optional `slug`. Copying the fields instead would let the
  create and edit forms drift apart.
- **Exception families (5):** `GoogleCancelledError`, `GoogleUnavailableError` and others subclass
  `GoogleSignInError`, so the route can catch every Google sign-in failure in one place, or one
  specific case. `DependencyCycleError(SeedError)` follows the same pattern.

### Low-cohesion readings: Multifaceted abstraction (8)

DPy treats a Python module as a class and measures LCOM (lack of cohesion) across its functions.

- **Route modules and `api/deps.py` (6):** in `api/v1/assistant.py`, the three handlers
  (`get_conversation`, `ask_question`, `start_new_conversation`) share no state, so LCOM is 1 by
  construction. Modules are already split by resource, and splitting them per endpoint would only
  add files.
- **`SignupRequest`, `ConsulateIn` (2):** each Pydantic field validator checks one field and never
  touches another, so these classes always read as low-cohesion.

### `Settings`: Multifaceted abstraction (1)

`core/config.py`'s `Settings` really does mix concerns (database, auth, SMTP, Google, assistant).
We keep one class on purpose. It is the single place every environment variable is read, and
splitting it would rename the variables that `docker-compose.yml` and the course VM's `.env`
depend on. This is a known trade-off, not an oversight.

### Data-only schemas: Broken modularization (1)

`schemas/admin_tasks.py` has only data members and no methods. Request and response schemas are
data by design (DTOs); the behaviour lives in `services/admin_tasks.py`.

### Our layering: Feature envy (20)

The backend is layered: thin route handlers → services → models (CLAUDE.md §9). Each layer is
meant to use the one below it, which is exactly what DPy reads as "envy":

- **Route handlers, dependencies and cookie helpers (8):** e.g. `get_answerer`, `get_task`,
  `admin_login`, and `set_session_cookies` / `clear_session_cookies`, which set cookies on FastAPI's
  `Response` from the settings. Their job is to call services or the framework.
- **Services (6):** e.g. `sessions.revoke_session` builds an `UPDATE refresh_tokens ...` query and
  hashes the token. Coordinating the ORM and security helpers is what a service does.
- **Seed command line (3):** `seed/__main__.py` and `seed/create_admin.py` wire the database
  session, loader and settings together.
- **Answerers (3):** `KeywordAnswerer`, `ModelAnswerer` and `CannedAnswerer` combine knowledge
  retrieval, the model client and the fixed starter answers; the collaborators are injected (#47).

Moving these functions into the modules they "envy" would put database queries into models or
route logic into services, which would break the layering the rest of the design depends on.

## What we tried and reverted

We measured DPy after each change, and dropped two changes that didn't reduce smells:

- **`SessionResponse.for_user()`:** building the response from the user inside the schema, to
  clear `set_session_cookies`'s feature envy. DPy still flagged it, so it only added code.
- **`EmailToken.issue()` and `RefreshToken.issue()`:** moving token creation onto the models.
  DPy then flagged the new methods (they use the security helpers), raising the total to 66.

## Second pass (#202): DPy 0.0.7 in CI, 3 Dec 2026

We measured again after the December features. This pass uses CI's **`backend-smells`** job,
DPy 0.0.7, because the local 1.8.0 download is quarantined by Windows Defender. Before: develop at
`452d8efb` (pipeline 470506). After: `e37d7eb` (pipeline 470804).

0.0.7 has no feature envy or deficient encapsulation checks. The 0.0.7 rows were in
[design-smells.csv](design-smells.csv) with `tool` = `DPy 0.0.7 (CI, #202)` until the fourth pass
(below) rebuilt the CSV from DPy 1.8.0 alone; they are in its git history (`git show 094c514:docs/smells/design-smells.csv`).
The counts and fixes below still describe that pass.

| Design smell (0.0.7) | Before | After | Fixed | Justified |
|---|---|---|---|---|
| Broken hierarchy | 53 | 43 | 10 | 43 |
| Wide hierarchy | 2 | 1 | 1 | 1 |
| Multifaceted abstraction | 16 | 17 | 1 | 17 |
| Broken modularization | 2 | 2 | | 2 |
| **Total** | **73** | **63** | **12** | **63** |

### What was fixed

**Errors that weren't really subtypes (3 broken hierarchy; test `0c10077`, code `a258244`).**
- **What:** `GuideNotFound` and `NoOfficeToVisit` subclassed `TaskNotFound`, and `InvalidAnswers`
  subclassed `StatusNotAllowed`. They did that only to reuse the HTTP mapping. "This task has no
  guide" is not "task not found", and the mapping only worked because the subclass was caught
  first.
- **Fix:** each is now its own `LookupError` or `ValueError`, with its own row in
  `errors.CHECKLIST_ERRORS`. The status codes and messages are the same. The red test asserts both
  the answer and `not issubclass(...)`.

**A base class used to share a setting (7 broken hierarchy + 1 wide hierarchy; `29298b7`).**
The guide editor's seven input models inherited from `_Strict` only to get `extra="forbid"`. The
setting is now shared by composition, and the API is unchanged:

```python
STRICT_INPUT = ConfigDict(extra="forbid", populate_by_name=True)

class GuideIn(BaseModel):
    model_config = STRICT_INPUT
```

**Two routers in one module (1 multifaceted abstraction; `5afdcb2`).** `api/v1/problem_reports.py`
held both the student "report a problem" route and the admin queue. The queue moved to
`api/v1/admin_reports.py`, like every other admin area, and the URLs are unchanged. DPy doesn't
report the new module.

### Found by reading the code, not by DPy: handlers that skipped the service layer (`e37d7eb`)

`api/v1/admin_schools.py` and `api/v1/admin_organisations.py` queried, stamped and committed inside
the route handlers, and the organisations one hashed invite tokens there too. They were the only
place the backend broke its own handler → service → model rule. The logic moved to
`services/admin_schools.py` and `services/admin_organisations.py`. These raise domain errors
(`SchoolNotFound`, `ShortNameTaken`, `OrganisationNotFound`, `UnknownSchool`, `NameTaken`), and
each handler maps them in one `_http_errors` function.

The only database access left in `api/` is `deps.py` loading the signed-in user. That is the
dependency's job.

### Why the rest is justified (63)

- **Broken hierarchy (43).**
  - 28 are SQLAlchemy models subclassing `Base`. That is how declarative mapping works, and `Base`
    carries the constraint naming convention.
  - 10 are response schemas that are their parent plus fields, such as the task page (a checklist
    row plus details). Inheriting keeps related API shapes from drifting apart.
  - 5 are real IS-A error families: `DependencyCycleError` is a `SeedError`, and the four Google
    errors are `GoogleSignInError`s that the callback catches together.
- **Wide hierarchy (1).** `Base`, with its 28 models.
- **Multifaceted abstraction (17).**
  - **12 route or dependency modules.** Their handlers are stateless functions that share no
    module state, so 0.0.7 always gives them LCOM 1. They are grouped by resource, which is the
    cohesion that matters for routes. Two of them, `onboarding` and `admin_guides`, are newly
    reported: they appeared only because `b0fd3e9` removed their private 422 wrappers.
  - **`services/organisations`.** 54 lines about one concept, organisation membership.
  - **3 Pydantic schemas.** Each validator checks one field.
  - **`Settings`.** One field per environment variable.
- **Broken modularization (2).** Data-only schema modules, which is what Pydantic schemas are.

## Third pass (#177), 4 Dec 2026: DPy 1.8.0

The #177 long-statement fixes
([implementation-smells.md](implementation-smells.md#third-pass-177-dpy-180-long-statements-4-dec-2026))
moved one Feature envy instance: `sessions.revoke_session` is no longer reported (it now shares
`_revoke` and `_token_is` in its own module), and `email_tokens.replace_link` is, because it makes
the token with `app.core.security` as the two functions it replaced did. Both rows are in
[design-smells.csv](design-smells.csv).

The same 1.8.0 run reports 61 Feature envy instances in all; 36 of them were not in the CSV yet.
The fourth pass triaged them.

## Fourth pass, 6 Dec 2026: CSV rebuilt from DPy 1.8.0

The CSV mixed three runs: the first 1.8.0 pass, the 0.0.7 CI pass (#202) and the 1.8.0 rerun
(#177). They count differently, so one smell could appear twice and the totals didn't add up.
DPy 1.8.0 (licensed) ran again on `develop` `094c514`, after #199 and #202, with the command
above (`-i app` from `backend/`; running it on all of `backend/` gives different feature envy
results). [design-smells.csv](design-smells.csv) now has exactly one row for each smell that run
reports, `tool` = `DPy 1.8.0 (local, 6 Dec 2026)`, plus the two earlier 1.8.0 rows marked fixed.
A row that matched an earlier one (same smell, file and function) kept its justification.

| Design smell (1.8.0) | Reported | Justified |
|---|---|---|
| Feature envy | 61 | 61 |
| Broken hierarchy | 43 | 43 |
| Multifaceted abstraction | 17 | 17 |
| Broken modularization | 2 | 2 |
| Wide hierarchy | 1 | 1 |
| **Total** | **124** | **124** |

- **Feature envy (61).**
  - **30 are route handlers.** DPy says they belong in `deps` because their parameters are the
    FastAPI dependencies (`VerifiedUser`, `AdminUser`, `Db`). Each one calls one service and maps
    its domain errors to HTTP. Two (`update_task_status`, `finish_guide`) also pass the result to
    `background_email.email_next_step`, so the services stay free of mail transport.
  - **27 are services joining their collaborators.** Examples: `checklist.item` and
    `guides.save_progress` use pure rule modules (`checklist_rules`, `guide_flow`) that are kept
    free of ORM types on purpose. `admin_tasks._task_slug` and `admin_emergency._free_slug` use
    the shared `services/slugs.py` (#202). `admin_organisations.create_invite` uses
    `core.url_tokens` (#199).
  - **4 others:** three functions in the seed command-line entry points and one Pydantic
    validator (`PlaceIn.phone_is_dialable`).
- **Broken hierarchy (43), Wide hierarchy (1), Multifaceted abstraction (17), Broken modularization
  (2).** The same instances, and reasons, as the second pass above, now as reported by 1.8.0.

Implementation and architecture smells were rebuilt the same way
([implementation-smells.md](implementation-smells.md#fourth-pass-6-dec-2026-csv-rebuilt-from-dpy-180),
[architecture-smells.md](architecture-smells.md#fourth-pass-6-dec-2026-csv-rebuilt-from-dpy-180)).

## Re-running

After a change in `backend/app`, check the `backend-smells` job (DPy 0.0.7) on the merge request, or run DPy 1.8.0 as above, and compare
`dpy-out/app_design_smells.json` with [design-smells.csv](design-smells.csv). Add a row for every
new design smell, with a status and a justification, or fix it.
