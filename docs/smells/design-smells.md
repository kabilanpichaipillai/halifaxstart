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
  specific case. `DependencyCycleError(SeedError)` follows the same pattern. (The four Google
  subclasses were removed in the [sixth pass](#sixth-pass-176-7-dec-2026-broken-hierarchy).)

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

0.0.7 has no feature envy or deficient encapsulation checks. The first-pass rows for those still
stand. The new rows are at the end of [design-smells.csv](design-smells.csv), with `tool` =
`DPy 0.0.7 (CI, #202)`.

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

The same 1.8.0 run reports 61 Feature envy instances in all, 36 of them not yet in the CSV. The
next section triages and fixes them.

## Fourth pass (#176), 5 Dec 2026: Feature envy

DPy 1.8.0 locally, on `develop` `04da60c` (after #177). DPy flags a function when it uses more
names from other modules than from its own, and names the module it seems to belong in. Feature
envy went from **61 to 53**, with no new instance. DPy was rerun after every commit, and a move
that only made DPy flag a different function was reverted. The 36 rows that weren't triaged are
in [design-smells.csv](design-smells.csv) with `tool` = `DPy 1.8.0 (local, #176, 5 Dec 2026)`.

| Commit | Change | Feature envy no longer reported |
|---|---|---|
| `7510a77` → `a563712` | Test first, then the phone and website rules are types (`DialablePhone`, `HttpsUrl` in `schemas/validators.py`), used by places, consulates and emergency numbers instead of three copied validators | `admin_places.phone_is_dialable` (also Multifaceted abstraction on `ConsulateIn` and `PlaceIn`) |
| `af93cc3` → `0d8c597` | Test first, then `slugs.unique_slug(db, column, text, fallback)`; the two wrappers around `slugify` + `free_slug` are gone | `admin_tasks._task_slug`, `admin_emergency._free_slug` (also one long statement) |
| `d99a7f6` → `92f9382` | Test first, then `guide_flow.fits` (saved progress still fits the guide) and `guide_flow.status_after`; `guides._load` split into `_active_guide` and `_saved_progress` | `guides.progress`, `guides._load` |
| `47fcaef` → `d0dc078` | Test first, then `url_tokens.new_token()` (in `core/security.py` until #199 split it) returns a new token and its hash, used for email links, refresh tokens and organisation invites | `admin_organisations.create_invite`, `email_tokens.replace_link`, `sessions._add_refresh_token` |

Before, the place and consulate schemas each carried the same validator (places borrowed the
consulates schema's pattern to do it):

```python
@field_validator("phone")
@classmethod
def phone_is_dialable(cls, phone: str | None) -> str | None:
    if phone is None:
        return phone
    digits = sum(char.isdigit() for char in phone)
    if not PHONE_PATTERN.fullmatch(phone) or digits < MIN_PHONE_DIGITS:
        raise ValueError("Enter a phone number of at least 3 digits")
    return phone
```

After, the rule is written once and each schema declares the type:

```python
# schemas/validators.py
DialablePhone = Annotated[str, AfterValidator(_dialable)]

# schemas/admin_places.py, admin_consulates.py, emergency.py
phone: DialablePhone | None = Field(default=None, max_length=30)
```

### What was tried and reverted

| Function | Attempt | Result |
|---|---|---|
| `guides.save_progress` | Move the two checks into a local `_check_move` | DPy flagged `_check_move` instead |
| `checklist._personal_item` | Move it into `checklist_rules` | DPy flagged `add_personal_task` instead, plus one long statement |
| `admin_assistant.summary` | Return the day's usage and limit together from `assistant_usage.usage_on` | Still reported; nothing gained |

### Why the other 30 new rows are kept

- **22 route handlers** (`admin_*`, `assistant`, `checklist`, `guides`, `onboarding`,
  `problem_reports`, `profile_address`, `task_feedback`, `task_page`): each takes its
  dependencies from `deps` (`VerifiedUser`, `AdminUser`, `Db`, `Mailer`) or the error mapper and
  makes one service call. That is the thin-handler design described above ("Our layering").
- **8 service functions**, each with its own reason in the CSV:
  - `checklist.item` and `_personal_item` call the pure rules that are kept free of the database
    on purpose.
  - `guides.save_progress`, `admin_assistant.summary` and `weekly_summary._pending_summaries`
    combine a rules module with the database.
  - `assistant._unanswered` would create a cycle if moved.
  - `assistant_usage.daily_question_limit` is one line.
  - `next_step.next_step_email` would put email content into the settings module.

Eight more rows changed only the module DPy suggests (e.g. `auth.verify_email` now points to
`clock` instead of `email_tokens`). They are the same functions, justified as before.

## Fifth pass (#176), 7 Dec 2026: Multifaceted abstraction

DPy 1.8.0 locally, on !152 after develop was merged in (`9847aee`). DPy reports Multifaceted
abstraction when a class or module has three or more functions and LCOM 1: none of them calls
another. A shared constant does not count; a shared private function does. That is why
`admin_schools`, `admin_emergency` and `admin_organisations`, which route errors through a local
`_http_errors()`, were never reported. Multifaceted abstraction went from **15 to 9**, and Feature
envy from **53 to 45** as a side effect, with no new instance. Every error answer is unchanged: the
OpenAPI document is identical before and after, and the auth schemas give the same value or the
same errors (type, `loc`, message) for 520 inputs.

| Commit | Change | No longer reported |
|---|---|---|
| `d204ef2` → `e759113` | Test first, then `NormalisedEmail` (trimmed, checked, lowercased) and `NewPassword` (the #6 rules) are types in `schemas/auth.py`, used by sign-up, Forgot password and Reset password instead of copied validators | Multifaceted abstraction on `SignupRequest` |
| `01bad39` → `732cf25` | Tests first that pin the status and message of every admin tasks, guides and places error, then one `_http_errors()` per module maps its service errors, as `admin_schools` already did | Multifaceted abstraction on `admin_tasks`, `admin_places`, `admin_guides`, `admin_consulates`, `onboarding`; Feature envy on `create_task`, `update_task`, `create_place`, `update_place`, `create_guide`, `update_guide`, `save_onboarding`, `complete_onboarding` |

Before, each route repeated the mapping for the errors it could meet:

```python
async def update_task(task_id: int, body: TaskIn, admin: AdminUser, db: Db) -> TaskAdminOut:
    try:
        return await service.update_task(db, task_id, body, admin)
    except service.TaskNotFound:
        raise NOT_FOUND from None
    except service.TaskRuleError as exc:
        raise unprocessable(exc) from None
```

After, the module states each answer once and every route goes through it:

```python
async def _http_errors(call: Awaitable[T]) -> T:
    try:
        return await call
    except service.TaskNotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found") from None
    except service.SlugTaken:
        raise HTTPException(status.HTTP_409_CONFLICT, "That slug is already used") from None
    except service.TaskRuleError as exc:
        raise unprocessable(exc) from None


async def update_task(task_id: int, body: TaskIn, admin: AdminUser, db: Db) -> TaskAdminOut:
    return await _http_errors(service.update_task(db, task_id, body, admin))
```

One wrapper per module is safe because, in each module, an error type always has the same status
and message, and each service only raises errors its routes already answered.

### Why the other 9 are kept

| Instance | Reason |
|---|---|
| `checklist`, `guides`, `task_page` | Their routes already share the error mapping, through `errors.checklist_http_errors`. A local wrapper around it would only move the metric |
| `admin_assistant`, `assistant` | One try block each: there is no repeated mapping to share |
| `profile_address` | Each route answers different errors (409 before onboarding, 422 for a refused address, no suggestions when the search is down) |
| `deps` | Four independent FastAPI dependencies |
| `core/config.Settings` | One field per environment variable; splitting it would rename the variables docker-compose and the VM use |
| `services/organisations` | One small concept, organisation invites and membership |

## Sixth pass (#176), 7 Dec 2026: Broken hierarchy

DPy 1.8.0 locally, on !154. DPy reports Broken hierarchy when a class inherits from one of ours
and uses nothing it inherits. Broken hierarchy went from **43 to 39**, with no new instance.

| Commit | Change | No longer reported |
|---|---|---|
| `359dba7` → `b391695` | Test first, then one `GoogleSignInError(code)` replaces the four subclasses that only set a different `code`. The codes are module constants with a `Literal` type (`UNAVAILABLE`, `CANCELLED`, `UNVERIFIED`, `CONFLICT`, default `FAILED`) | `GoogleUnavailableError`, `GoogleCancelledError`, `GoogleEmailUnverifiedError`, `GoogleAccountConflictError` |

Before, a class per code, and nothing else differed:

```python
class GoogleCancelledError(GoogleSignInError):
    code = "cancelled"

raise GoogleCancelledError
```

After, the code is a value:

```python
class GoogleSignInError(Exception):
    def __init__(self, code: GoogleErrorCode = FAILED) -> None:
        super().__init__(code)
        self.code = code

raise GoogleSignInError(CANCELLED)
```

Every redirect is unchanged (`?google_error=unavailable|cancelled|unverified|conflict|failed`,
pinned by `test_auth_google.py`). `/auth/google/start` now catches `GoogleSignInError`, which there
can only mean Google is not set up. A first version used a `StrEnum` for the codes; DPy then
reported the enum (Broken modularization) and two functions that use it (Feature envy), so it was
replaced by plain constants before committing.

### Why the other 39 are kept

| Instances | Reason |
|---|---|
| 28 SQLAlchemy models | A mapped table must subclass the declarative `Base`, which holds the metadata and naming convention Alembic uses. Imperative mapping would rewrite every model for no design gain |
| 10 Pydantic schemas | Each is its parent plus fields (`TaskDetail(ChecklistItem)`, `SessionResponse(AuthUser)`, `TaskCreate(TaskIn)`, the admin `*Out` shapes, `PersonalTaskUpdate`). Composition would nest the JSON and break the web app's contract; copying fields would let the shapes drift |
| `DependencyCycleError(SeedError)` | A real specialisation: it carries the cycle path, and the tests catch it on its own |

## Seventh pass (#177), 7 Dec 2026: Broken and wide hierarchy

DPy 1.8.0 locally, on `develop` `7632d5f` (after !152, !154, !155 and !156). Broken hierarchy went
from **39 to 38**, with no new instance. Wide hierarchy stays at 1.

| Commit | Change | No longer reported |
|---|---|---|
| `afb3eb9` → `5acf919` | Test first, then `PersonalTaskIn` serves both adding and editing a personal task (#21). `PersonalTaskUpdate` was an empty subclass of `PersonalTaskCreate`: same three fields, same limits | `PersonalTaskUpdate` |

The request bodies are unchanged. Diffing the OpenAPI document before and after shows only the
schema name: `PersonalTaskCreate` and `PersonalTaskUpdate` become one `PersonalTaskIn`, with the
same fields, limits and `additionalProperties: false`. The web app's clients are written by hand, so
nothing there changes.

### Why the other 38, and the wide hierarchy, are kept

| Instances | Reason |
|---|---|
| 28 SQLAlchemy models (Broken hierarchy) and `Base` with 28 direct subclasses (Wide hierarchy) | A mapped table must subclass the declarative `Base`, which holds the one metadata and naming convention Alembic uses. Grouping bases (e.g. `AuthBase`) between `Base` and the tables would do nothing, and DPy would then report each table and each grouping base as Broken hierarchy: one Wide hierarchy traded for more Broken hierarchy |
| 9 Pydantic schemas | A real IS-A: create = edit + key (`TaskCreate`, `GuideCreate`, `ConsulateCreate`), detail = row + more (`TaskDetail`, `GuideAdminOut`, `TaskFeedbackDetail`), admin view = student view + admin fields (`ConsulateAdminOut`, `SchoolAdminOut`), `SessionResponse(AuthUser)`. Composition would nest the JSON and break the web app's contract; copying fields would let the shapes drift |
| `DependencyCycleError(SeedError)` | A real specialisation: it carries the cycle path, and the tests catch it on its own |

## Current CSV (#202), 7 Dec 2026: rebuilt from one DPy 1.8.0 run

Until this pass the CSV mixed runs that count differently: the first 1.8.0 pass, the 0.0.7 CI pass
(#202, which flags magic numbers and complex methods but no feature envy) and the 1.8.0 passes of
#176 and #177. The same smell could appear twice, and the totals didn't add up to any one run.
DPy 1.8.0 ran again on `develop` `aa6d9ee` (after #176 and #177: !152, !154-!157) merged with
!153, with the command above (`-i app` from `backend/`). [design-smells.csv](design-smells.csv) now has:

- **one row for each smell that run reports**, `tool` = `DPy 1.8.0 (local, 7 Dec 2026)`. Each row
  kept the justification of the most recent earlier 1.8.0 row for the same smell, file and
  function (#176/#177 on 7 Dec first, then the 6 Dec rebuild, then older passes);
- **then the earlier 1.8.0 rows marked fixed**, with their own tool and commit (31 rows).

Rows from the 0.0.7 CI pass were removed; they are in the CSV's history
(`git show 094c514:docs/smells/design-smells.csv`). Every smell the 6 Dec rebuild listed and this
run no longer reports has a fixed row with its commit: 13 by `732cf25` (one error wrapper per admin
route module), 4 by `b391695` (one Google sign-in error), 3 each by `d0dc078` (`url_tokens.new_token`)
and `a563712` (shared phone and website types), 2 each by `0d8c597` (`slugs.unique_slug`) and
`92f9382` (guide rules in `guide_flow`), 1 each by `e759113` (shared auth field types) and
`5acf919` (one `PersonalTaskIn`, seventh pass above).

| Design smell (1.8.0, 7 Dec) | Reported | Justified | Open | 6 Dec rebuild |
|---|---|---|---|---|
| Feature envy | 45 | 45 (5 partly refactored) | 0 | 61 |
| Broken hierarchy | 38 | 38 | 0 | 43 |
| Multifaceted abstraction | 9 | 9 | 0 | 17 |
| Broken modularization | 2 | 2 | 0 | 2 |
| Wide hierarchy | 1 | 1 | 0 | 1 |
| **Total** | **95** | **95** | **0** | **124** |

- **Feature envy (45).**
  - **22 in `api/`:** route handlers and `deps`. DPy says they belong in `deps` because their
    parameters are the FastAPI dependencies (`VerifiedUser`, `AdminUser`, `Db`). Each one calls one
    service and maps its domain errors to HTTP.
  - **20 in `services/`:** services joining their collaborators, mostly the pure rule modules
    (`checklist_rules`, `guide_flow`) kept free of ORM types on purpose. Five (`auth`,
    `organisations`, `password_reset`) are marked partly refactored: #177 moved their shared
    queries into `email_tokens` and `editors`, and DPy now points at those helpers.
  - **3 in `seed/`:** the command-line entry points (`seed/__main__.main`,
    `create_admin.create_admin` and `main`), which only wire the loaders together.
- **Multifaceted abstraction (9):** six handler modules and `deps` (DPy treats a module of
  independent functions as one class, so LCOM is 1 by construction) plus `Settings` and
  `services/organisations`.
- **Broken hierarchy (38), Wide hierarchy (1), Broken modularization (2):** the reasons in the
  sixth and seventh passes above.

Implementation and architecture smells were rebuilt from the same run
([implementation-smells.md](implementation-smells.md#current-csv-202-7-dec-2026-rebuilt-from-one-dpy-180-run),
[architecture-smells.md](architecture-smells.md#current-csv-202-7-dec-2026-rebuilt-from-one-dpy-180-run)).

## Re-running

After a change in `backend/app`, check the `backend-smells` job (DPy 0.0.7) on the merge request, or run DPy 1.8.0 as above, and compare
`dpy-out/app_design_smells.json` with [design-smells.csv](design-smells.csv). Add a row for every
new design smell, with a status and a justification, or fix it.
