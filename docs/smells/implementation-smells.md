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

## Re-running

After a change in `backend/app`, run DPy 1.8.0 as above and compare
`dpy-out/app_implementation_smells.json` with [implementation-smells.csv](implementation-smells.csv).
Fix new smells where the code is genuinely unclear; otherwise add a row with a justification.
