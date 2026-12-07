# Implementation smells (#177)

What DPy reports as implementation smells in `backend/app`, what we fixed, and why we keep the
rest. The row-by-row list, with the fixing commit or a justification for every instance, is
[implementation-smells.csv](implementation-smells.csv). Design smells are in
[design-smells.md](design-smells.md).

## How it was measured

[DPy](https://www.designite-tools.com/products-dpy) 1.8.0, run locally from `backend/` on
24 Nov 2026 after each commit:

```bash
DPy analyze -i app -o dpy-out        # DPy.exe on Windows
```

## Summary

| Implementation smell | Before | After | Fixed | Justified |
|---|---|---|---|---|
| Magic number | 7 | 0 | 7 | |
| Long identifier | 1 | 0 | 1 | |
| Complex method | 4 | 0 | 4 | |
| Complex conditional | 1 | 0 | 1 | |
| Long parameter list | 2 | 0 | 2 | |
| Empty catch block | 7 | 7 | | 7 |
| Long statement | 123 | 123 | | 123 |
| **Total** | **145** | **130** | **15** | **130** |

Design smells stayed at 65 throughout: none of these changes added one.

## Before refactoring: pinning behaviour (`aa53c24`)

Coverage showed that some code we were about to change was never reached by a test: a Google
callback with an error or no code, an ID token without `sub` or `email`, Google unreachable or
sending no ID token, Google switched off before the callback, and an office's typical wait. We
added tests for those first. They pass on the old code, so they pin what it does, and every
refactor below had to keep them, and all other tests, passing unchanged.

## What was fixed

### Magic numbers and a long identifier (`3aba7e5`): 8 smells

Bare numbers became names that say what they mean:

```python
# before
if response.status_code != 200:
if response.status_code == 429:
return (time.monotonic() - started) * 1000
access_max_age = settings.access_token_minutes * 60

# after
if response.status_code != httpx.codes.OK:
if response.status_code == httpx.codes.TOO_MANY_REQUESTS:
return (time.monotonic() - started) * MS_PER_SECOND
access_max_age = int(timedelta(minutes=settings.access_token_minutes).total_seconds())
```

The plural-folding length in `knowledge._stem` is `_SHORT_WORD_LENGTH`, and
`Settings._require_real_secret_outside_dev` (32 characters) is now `_require_real_secret`.

### Complex methods and a complex condition (`e124930`): 5 smells

Each long function now reads as a list of named steps, with one small helper per check:

```python
# after: services/onboarding.py, _check_answers (cyclomatic complexity 14 before)
values = answers.model_dump(include=answers.model_fields_set)
_require_answered(values)
if "school_id" in values:
    await _check_school(db, values["school_id"])
if "program" in values:
    values["program"] = _clean_program(values["program"])
if "arrival_date" in values:
    _check_arrival(values["arrival_date"], today)
if "home_country" in values:
    values["home_country"] = _country_code(values["home_country"])
return values
```

- `seed/loader._check_task_rows` (9): one `_require_known` check for tasks, schools and places,
  with the same error messages as before.
- `api/v1/auth.google_callback` (8): `_check_google_callback` and `_landing_page` extracted.
- `services/knowledge._place_text` (7): one `_labelled("Hours", ...)` line per detail.
- `services/google_auth.read_id_token`: `if not isinstance(sub, str) or not isinstance(email,
  str) or not sub or not email` became `if not (_is_filled(sub) and _is_filled(email))`.

### Long parameter lists (`8ea2dcc`): 2 smells

`google_callback` (7 parameters) and `create_invite` (6) took `BackgroundTasks` plus the email
sender only to send an email after the response. Both now take one `Mailer`
(`app/api/background_email.py`):

```python
# before
background_tasks.add_task(send_verification_email, sender, user.email, token)

# after
mailer.send(send_verification_email, user.email, token)
```

Google's `code`, `state`, `error` and flow cookie arrive as one `GoogleCallback` dependency. We
compared the OpenAPI schema of both routes before and after: the query, cookie and path
parameters are identical, so the web app is unaffected.

## How DPy counts, learned along the way

Three of our first attempts created new smells, which we then undid. Each one shows a rule worth
knowing before refactoring for DPy:

| What we did first | What DPy reported | What we did instead |
|---|---|---|
| Moved a failure redirect into a helper, leaving `except ...: return helper(...)` | Empty catch block | Kept the 3-line handling inside the `except` |
| Wrote a two-line docstring for a new helper | Long statement (168 characters) | One-line docstring, detail in a comment |
| Built `_place_text`'s parts as one five-item list | Long statement (253 characters) | Short `parts.append(...)` statements |

DPy also counts every `and`/`or` towards cyclomatic complexity, so `_check_answers` needed the
program clean-up and the arrival check extracted as well before it dropped below 7.

## Why the rest is justified

### Long statement (123)

None of these is a long line: ruff holds every physical line to 100 characters. DPy joins a
statement that spans several lines and measures the result:

- **Docstrings (49):** e.g. `seed/loader.load_consulates`, whose multi-paragraph docstring
  counts as one 984-character "line".
- **Statements formatted over several lines (73):** SQLAlchemy queries, schema constructors with
  keyword arguments, and literals, e.g. `admin_tasks.to_out`'s `TaskAdminOut(...)` call over 20
  lines.
- **One multi-line string (1):** the assistant's `SYSTEM_PROMPT`.

Shortening them would mean worse docstrings or cramming queries onto fewer lines, which is the
opposite of readable.

### Empty catch block (7)

None of these is empty. Each handles the error with a deliberate fallback, and DPy calls an
`except` whose only statement is a `return` "empty":

```python
except (VerificationError, InvalidHashError):   # core/security.verify_password
    return False                                # a wrong password is "not verified"
except ValueError:  # 29 February in a non-leap year     (services/onboarding.add_years)
    return day.replace(year=day.year + years, day=28)
```

The others return `None` for an unreadable token, `[]` when a student hasn't finished onboarding
yet, and redirect back with `?google_error=unavailable` when Google sign-in isn't configured.

## Second pass (#202): DPy 0.0.7 in CI, 3 Dec 2026

By December the guide editor, address, assistant monitor, notifications and organisations work had
landed, so we measured again. The local 1.8.0 copy could no longer be run (Windows Defender
quarantines the download), so this pass uses CI's **`backend-smells`** job (DPy 0.0.7). Before:
develop at `452d8efb` (pipeline 470506). After: `e37d7eb` (pipeline 470804). The rows are at the end
of [implementation-smells.csv](implementation-smells.csv), with `tool` = `DPy 0.0.7 (CI, #202)`.
0.0.7 counts differently from 1.8.0 (it flags every HTTP status literal, for example), so compare
each tool's numbers only with themselves.

| Implementation smell (0.0.7) | Before | After | Fixed | Justified |
|---|---|---|---|---|
| Magic number | 59 | 0 | 59 | |
| Complex method | 5 | 0 | 5 | |
| Long identifier | 1 | 0 | 1 | |
| Long message chain | 3 | 3 | | 3 |
| Empty catch block | 8 | 8 | | 8 |
| Long statement | 227 | 237 | | 237 |
| **Total** | **303** | **248** | **65** | **248** |

**Pinned first (`2fd8887`).** Characterisation tests for every branch the refactor would touch
that no test reached yet: a refused new guide, PUT/PATCH on an unknown guide, an unknown school on
a place edit, turning a school on or off, a task title with no letters, an address result with no
street, an unknown guide step type, and the SMTP sender. They pass on the old code. The full suite
(1539 tests, 98 % line coverage) passes unchanged after every commit below.

### Magic numbers (59)

- **HTTP status codes, 39 (`b0fd3e9`).** Route `responses={...}` keys use `fastapi.status` names.
  Every `HTTPException(422, str(error))`, copy-pasted in eight handler modules, becomes
  `unprocessable(error)` in `api/v1/errors.py`. That helper is built on
  `http.HTTPStatus.UNPROCESSABLE_ENTITY` because Starlette renamed its own 422 constant, and only
  the standard-library name works on every version.

  ```python
  # before                                   # after
  raise HTTPException(422, str(error))       raise unprocessable(error)
  responses={404: {...}}                     responses={status.HTTP_404_NOT_FOUND: {...}}
  ```

- **Other numbers, 16 (`3f52043`).**
  - `secrets.token_urlsafe(32)` was repeated in five places. They now call
    `core.security.generate_url_token()`, and the size is set once, as `URL_TOKEN_BYTES = 32`.
  - New names: `PKCE_VERIFIER_BYTES`, `GOOGLE_HTTP_TIMEOUT_SECONDS`, `SMTP_TIMEOUT_SECONDS`,
    `FERNET_KEY_BYTES`, `LAST_DAY_OF_SHORT_FEBRUARY`, `CENT_DIGITS` and `MIN_QUESTION_CHOICES`.
  - The admin task search reuses the length limits from its schema.
  - The feedback percentage, `(200 * h + n) // (2 * n)`, is now `Decimal.quantize(ROUND_HALF_UP)`
    with `PERCENT = 100`, so the rounding rule can be read off the code.
- **Slug lengths, 4 (test `1dee4b2`, code `46d202f`).** Admin tasks, places and emergency contacts
  each had their own slugify and "first free slug" code, which differed slightly. They now share
  `services/slugs.py` (`slugify`, `free_slug`, `SLUG_MAX = 100`, `SUFFIX_ROOM = 5`). Emergency slugs
  now keep 95 characters before the suffix, like the other two, instead of 96.

### Complex methods (5) and a long identifier (1)

| Method (CC) | Commit | Change |
|---|---|---|
| `guide_content._check_step` (14), `check_guide` (7) | `c373323` | `_step_ids`, `_check_finish_is_last`, `_check_require_all`, `_check_option`: one reason to fail each, messages unchanged |
| `admin_tasks._apply` (7) | `2620e69` | `_load_schools`, `_check_place`, plain fields copied over `TASK_FIELDS` |
| `address_search.suggestions_from` (7) | `810d91d` | A `_canadian_labels()` generator; `dict.fromkeys` + `islice` de-duplicate and limit |
| `errors.checklist_http_errors` (7) | `97c4daf` | Table-driven, as below |
| `ESTIMATED_COST_PER_QUESTION_CAD` | `0e8729f` | `COST_PER_QUESTION_CAD` ("estimated" is in its comment and the response field) |

```python
# api/v1/errors.py: a new checklist error is one more row (Open/Closed), not another except block
CHECKLIST_ERRORS = (
    (OnboardingIncomplete, status.HTTP_409_CONFLICT, "Finish onboarding first"),
    (GuideNotFound, status.HTTP_404_NOT_FOUND, "This task has no guide"),
    ...
)
```

### Why the rest is justified (248)

- **Long statement (237).** As in the first pass, none of these is a long physical line, because
  ruff keeps every line at 100 characters or less. The 227 found before the refactor broke down as:

  | Kind | Count |
  |---|---|
  | Calls with keyword arguments | 74 |
  | Docstrings | 73 |
  | Fluent SQLAlchemy queries | 51 |
  | Data literals | 22 |
  | Wrapped conditions | 7 |

  The ten more than before come from code that moved or is new:
  - the admin schools and organisations queries moved from the handlers into services (`e37d7eb`);
    five instances moved with them, listed as "fixed" at the old place and "justified" at the new
    (a sixth, in `guide_content._check_step`, went away with the split);
  - new module docstrings (`slugs`, `admin_reports`, the two new services);
  - the `TASK_FIELDS` and `CHECKLIST_ERRORS` tables, which replace branching code.

  Shortening any of them would mean worse docstrings or harder-to-read queries.
- **Empty catch block (8).** None is empty. Each `except` returns a documented fallback:
  - False from `verify_password`;
  - None for a bad token or Google state;
  - `[]` before onboarding;
  - the 28th for 29 February;
  - "no address" for an unreadable one;
  - a redirect with `?google_error=`.

  0.0.7 calls any `except` whose body is a single `return` empty.
- **Long message chain (3).** Two are SQLAlchemy query builders, where each call returns a new
  query, which is the library's intended use. The third is the PKCE S256 challenge, written
  exactly as RFC 7636 §4.2 defines it.

## Third pass (#177): DPy 1.8.0, long statements, 4 Dec 2026

DPy 1.8.0 ran again locally (the Windows Defender block had cleared). On `develop` `e57c00d` it
reported **197 long statements**: the 123 from the first pass had grown with #202's new
services and moved lines. We fixed the ones where a shorter statement is also clearer code, and
kept the rest. The new rows are in [implementation-smells.csv](implementation-smells.csv) with
`tool` = `DPy 1.8.0 (local, #177, 4 Dec 2026)`. A row from an earlier pass that this pass fixed
keeps its tool and gets the new status.

DPy was rerun after every commit:

| Commit | What changed | Long statements | Fixed |
|---|---|---|---|
| `e57c00d` (develop) | Before | 197 | |
| `1b602f5` → `c4f1f6c` | Test first, then the five admin lists share one "row with its editor's email" query (`services/editors.py`) | 191 | 6 |
| `f73f6b7` → `df0d9e7` | Test first, then verification and reset links are issued, found and dated in one place (`services/email_tokens.py`), and every sign-out goes through `sessions.revoke_all_sessions` / `_revoke` | 181 | 10 |
| `7221058` | Admin services: query conditions and orderings named (`same_name`, `_matches(q)`, `_NEWEST_FIRST`, `_how_many(...)`) | 169 | 12 |
| `25f59b5` | Student services: conditions named (`theirs`, `_ticks_of(user, task)`, `failed_since`), small rules split out (`_offers`, `still_open`) | 149 | 20 |
| `bdd5ebe` | The invite check and `PlaceIn.as_json` (the two new ones that were code) | 147 | 2 |
| `f46383a` | The assistant summary reads each number before building the reply; knowledge builds task items in `_task_item` | 144 | 3 |
| **Total** | | **144** | **53** |

Each refactor kept the tests of the services it touched passing unchanged, and CI runs the full
backend suite on the merge request. The
three new helpers came test-first (`test_editors.py`, `test_email_tokens.py`,
`test_sessions_revoke.py`, failing before the code existed).

### What the fixes look like

Most fixes give a condition a name, so the query reads as one sentence. Before
(`services/checklist.py`):

```python
state = await db.scalar(
    select(StudentTaskState).where(
        StudentTaskState.id == task_id,
        StudentTaskState.user_id == user.id,
        StudentTaskState.is_personal.is_(True),
    )
)
```

After:

```python
theirs = (StudentTaskState.user_id == user.id) & StudentTaskState.is_personal.is_(True)
state = await db.scalar(select(StudentTaskState).where(StudentTaskState.id == task_id, theirs))
```

Where the same query was written in several services, it moved to one helper. The five admin
lists each wrote `select(Model, User.email).outerjoin(User, Model.updated_by == User.id)`; now:

```python
# services/editors.py
def with_editor_email(model: type) -> Select:
    """Each row with the email of the admin who last saved it, or None."""
    return select(model, User.email).outerjoin(User, model.updated_by == User.id)

# services/admin_schools.py
rows = await db.execute(with_editor_email(School).order_by(School.name))
```

The same happened for email links (`auth.py` and `password_reset.py` both deleted, created,
dated and looked up `EmailToken` rows) and for revoking refresh tokens (`password_reset.py`,
`google_auth.py` and `sessions.py`).

### Why the other 144 are kept

| Kind | Count | Example | Why |
|---|---|---|---|
| Docstrings | 86 | `api/deps.py` `get_verified_user` | DPy counts a whole docstring as one statement. Route handler docstrings are the endpoint descriptions in `/docs`, and the rubric asks for comments that explain why, so we keep them. Four of these were new since the first pass (`guides.save_progress` and `finish_guide`, `checklist.update_task_status`, `profile_address.suggest_addresses`): DPy reports them on the docstring's last line |
| Responses and rows built field by field | 30 | `admin_tasks.to_out` (`TaskAdminOut`, 23 fields) | One field per line is the clearest way to map a model to a schema; splitting it scatters one definition |
| Constants and tables | 10 | `api/v1/errors.py` `CHECKLIST_ERRORS` | A lookup table (or prompt text) read as one definition; #202 introduced the error table on purpose |
| Calls configured by keyword arguments, and typed constraints | 7 | `main.py` `add_middleware(CORSMiddleware, ...)`, `schemas/address.py` `AddressText` | One argument per line; nothing to name |
| Errors raised with a message | 4 | `schemas/auth.py` `PydanticCustomError(...)` | The code, the sentence the student sees and its value |
| Cookies | 4 | `session_cookies.set_session_cookies` | Path, HttpOnly, Secure and SameSite spelled out on purpose |
| Association tables | 3 | `models/task.py` `task_dependencies` | Two foreign-key columns in one `Table(...)` |

### Side effects on the other reports

- **Feature envy (design):** still 61. `sessions.revoke_session` is no longer reported, and
  `email_tokens.replace_link` is (it uses `app.core.security` to make the token, as the two
  functions it replaced did). See [design-smells.csv](design-smells.csv).
- **Feature concentration (architecture):** `app.services` is no longer reported after
  `df0d9e7`, because the new shared modules connect the auth services to the rest. That is a side
  effect, recorded in [architecture-smells.csv](architecture-smells.csv), not a change of design.

## Fourth pass (#177): long statements again, 7 Dec 2026

DPy 1.8.0 locally, on !155 (after the #176 passes and #199). It reported **147 long statements**:
142 justified, and 5 new docstrings from #199's split modules. Three kinds were worth fixing,
because the shorter statement is also clearer code. Long statements went from **147 to 132**,
with no new smell of any kind. DPy was rerun after every commit:

| Commit | What changed | Long statements | Fixed |
|---|---|---|---|
| `ab9b888` (!155) | Before | 147 | |
| `4cd2662` → `ef69771` | Test first, then `editors.admin_view(schema, row, **fields)` fills an admin response from the row's columns of the same name; the task, place, emergency, guide and organisation views pass only the fields that are not columns | 141 | 6 |
| `4cd2662` → `9f032e1` | Test first, then `session_cookies.cookie_flags()` gives every cookie HttpOnly, SameSite=Lax and Secure as configured; the session, refresh and Google flow cookies use it | 137 | 4 |
| `33204f8` | The five #199 docstrings become one line, with the detail in a comment (as the third pass did for its own helpers) | 132 | 5 |
| **Total** | | **132** | **15** |

Every admin response is unchanged: 18 of them (task, place, emergency, guide and organisation
lists, pages and saves) were saved before the refactor and compared after it, byte for byte.

Before (`services/admin_tasks.py`, 900 characters as one statement):

```python
def to_out(task: Task, email: str | None) -> TaskAdminOut:
    return TaskAdminOut(
        id=task.id,
        slug=task.slug,
        title=task.title,
        # ... 17 more fields copied one by one
        updated_by_email=email,
    )
```

After:

```python
def to_out(task: Task, email: str | None) -> TaskAdminOut:
    schools, prerequisites = (
        sorted(t.id for t in task.schools),
        sorted(t.id for t in task.prerequisites),
    )
    return admin_view(
        TaskAdminOut, task, school_ids=schools, prerequisite_ids=prerequisites, updated_by_email=email
    )
```

A first version also added `editors.ids_of()` for the sorted ids. DPy then reported Feature envy on
two `to_out` functions and Multifaceted abstraction on `editors`, so it was dropped before
committing.

### Why the other 132 are kept

- **Docstrings (84):** shortening them, or turning them into comments, only to satisfy DPy would
  break the docstring convention (PEP 257), and a route handler's docstring is its endpoint
  description in `/docs`.
- **Responses whose fields are computed (17):** `checklist.item`, `task_page.get_task_detail`,
  `get_visit_pack`, `emergency.get_emergency_info` and others. Most fields are worked out, not
  copied from a row, so `admin_view` does not apply; splitting them would only add temporaries.
- **Constants, tables and text (16):** `errors.CHECKLIST_ERRORS`, `SYSTEM_PROMPT`,
  `models.__all__`, the association tables. Each is one definition.
- **Single calls with keyword arguments (15):** the three `OutgoingEmail(...)`, `jwt.decode`,
  `client.post`, `add_middleware`, `raise PydanticCustomError(...)` and similar. Ruff already puts
  one argument per line.

## Current CSV (#202), 7 Dec 2026: rebuilt from one DPy 1.8.0 run

The CSV mixed rows from DPy 0.0.7 (CI, 100-character limit) and DPy 1.8.0 (120-character limit),
so one long statement could be listed twice with different lengths. DPy 1.8.0 ran again on
`develop` `aa6d9ee` (after #176 and #177: !152, !154-!157) merged with !153, with the command
above. [implementation-smells.csv](implementation-smells.csv) now has one row for each smell that
run reports, `tool` = `DPy 1.8.0 (local, 7 Dec 2026)`, followed by the 78 earlier 1.8.0 rows
marked fixed, which keep their tool and commit. Each new row kept the justification of the most
recent earlier 1.8.0 row for the same function (paired by the character count DPy reports when a
function has more than one). The 0.0.7 rows are in the CSV's history
(`git show 094c514:docs/smells/implementation-smells.csv`).

| Implementation smell (1.8.0, 7 Dec) | Reported | Justified | Open | 6 Dec rebuild |
|---|---|---|---|---|
| Long statement | 132 | 132 (2 partly refactored) | 0 | 148 |
| Empty catch block | 8 | 8 | 0 | 8 |
| **Total** | **140** | **140** | **0** | **156** |

The 16 long statements the 6 Dec rebuild listed and this run no longer reports are the ones the
fourth pass above fixed (`9f032e1`, `33204f8`, `ef69771`) and `0d8c597` (#176); each has a fixed
row. One justification was corrected: the second statement in `google_auth.read_id_token` is the
`jwt.decode(...)` call with keyword arguments, not a docstring as the 6 Dec row said.

**Refactored, still reported (2, `69fdff1`).** `task_page.get_task_detail` and
`emergency.get_emergency_info` awaited database queries in the middle of building the response.
They now read everything first and then build the response, which does no I/O, as `f46383a` did
for the assistant summary:

```python
# services/task_page.py, before
return TaskDetail(..., ticked_documents=await _ticked_documents(db, user, task),
                  has_guide=await _has_guide(db, task), place=await _place(db, task))
# after
ticked = await _ticked_documents(db, user, task)
has_guide = await _has_guide(db, task)
place = await _place(db, task)
return TaskDetail(..., ticked_documents=ticked, has_guide=has_guide, place=place)
```

The statements went from 477 to 330 and from 445 to 261 characters, still above 1.8.0's limit of
120 because what is left is a response built field by field, so the CSV marks them
`justified (partly refactored)`. The task page, visit pack, guide and emergency tests pass
unchanged.

## Fifth pass (#177): empty catch blocks, 7 Dec 2026

DPy 1.8.0 locally, on `develop` `aa6d9ee`, after the CSV rebuild above. Earlier passes justified
the empty catch blocks, because none of them is really empty: each `except` returns a deliberate
fallback. A probe run
showed exactly what DPy counts. It flags an `except` whose **only statement is a `return`**, but
not `contextlib.suppress(...)` followed by the return, and not an `except` that assigns the
fallback. All 8 could therefore be written so the fallback is visible without a one-line handler.
Empty catch blocks went from **8 to 0**, with no new smell of any kind (total 239 → 231):

| Commit | What changed | Fixed |
|---|---|---|
| `c3383d0` | Test first: every bad input keeps its fallback (wrong password or broken hash, bad, expired or malformed token, broken Google flow cookie, unreadable address, a student before onboarding), border cases for `add_years`, and `google_auth.is_enabled()` | |
| `60678f6` | `verify_password`, `decode_token`, `decode_flow` and `decrypt_address` use `with suppress(...)` and return the fallback after it. `load_knowledge` and `canned_answers._task_sources` call a new `checklist.checklist_if_onboarded()`, which also replaces `assistant_fallback._checklist`: three copies of the same `try` become one. `add_years` clamps the day with `calendar.monthrange` instead of catching the `ValueError` for 29 February | 7 |
| `a571756` | `google_start` checks `google_auth.is_enabled()` before it starts, instead of catching the error `authorization_url` raised when Google is not set up | 1 |

Before (`core/passwords.py`):

```python
def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False
```

After:

```python
def verify_password(password: str, password_hash: str) -> bool:
    # A wrong password and a broken hash are both just "no match": one generic error (§8).
    with suppress(VerificationError, InvalidHashError):
        return _password_hasher.verify(password_hash, password)
    return False
```

`add_years` no longer needs an exception at all:

```python
def add_years(day: date, years: int) -> date:
    year = day.year + years
    return day.replace(year=year, day=min(day.day, monthrange(year, day.month)[1]))
```

Behaviour is unchanged: the new tests pass before and after (except `is_enabled`, which is new),
and so does the rest of the suite. A two-line docstring on `checklist_if_onboarded` was reported as
a long statement, so it became one line with a comment before committing.

In [implementation-smells.csv](implementation-smells.csv) the 8 `justified` empty catch block rows
of the rebuild became `fixed` rows (with the commit above), listed after the other fixed rows.

## Re-running

After a change in `backend/app`, check the `backend-smells` job (DPy 0.0.7) on the merge request, or run DPy 1.8.0 as above, and compare
`dpy-out/app_implementation_smells.json` with [implementation-smells.csv](implementation-smells.csv).
Fix new smells where the code is genuinely unclear; otherwise add a row with a justification.
