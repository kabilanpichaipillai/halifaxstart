# Design principles: backend (#199)

How the FastAPI backend (`backend/app`) follows the principles from the course's *Software design
principles* lecture: high cohesion (measured with LCOM), low coupling (the six coupling types), the
package coupling principles (acyclic dependencies, stable dependencies, stable abstractions), the
four object-oriented principles (abstraction, encapsulation, modularization, hierarchy) and SOLID.
Each claim comes with the metric that backs it and an example from the code. Measured on 4 Dec
2026 over the 148 modules in `backend/app` (`develop` at `04da60c` plus the two #199 refactors below);
tests, Alembic migrations and scripts are left out. [Reproduce the numbers](#reproducing-the-numbers)
at the end.

## Structure at a glance

The code is layered by package, and every import points down:

```text
app/main.py           create_app(): CORS, routers (the composition root)
app/api/v1/           thin route handlers: HTTP in, schema out, domain errors -> status codes
app/api/deps.py       who is calling: OptionalUser, CurrentUser, VerifiedUser, AdminUser
app/services/         business rules (checklist engine, deadlines, DAG, guides, assistant, email)
app/jobs/, app/seed/  scheduled jobs and the content loader; they call services like a route does
app/schemas/          Pydantic request/response shapes (the API contract)
app/models/           SQLAlchemy tables
app/core/             settings, database session, passwords, URL tokens, JWTs (import nothing of ours)
```

Three rules keep the layers apart, and all three hold today:

| Rule | Check | Result |
|---|---|---|
| Services never see HTTP | modules in `app/services` that import `fastapi` | **0** |
| Handlers never query the database | `select(`, `db.execute`, `db.scalar` in `app/api` | **0** (only `deps.py` loads the signed-in user by id) |
| Nothing below `api` imports it | `from app.api` in `services`, `models`, `schemas`, `core` | **0** |

## Metrics

| Metric | Value | Threshold (smell rule) | Tool |
|---|---|---|---|
| Cyclomatic complexity per function | mean **1.76**, median 1, 90th percentile 3, max 9; 2 of 563 functions over 6, none over 10 | 10 (CI `C901`), 6 (DPy) | ruff `C901` |
| Function length (lines) | mean **7.9**, median 6, 90th percentile 16, max 49 | | `scripts/design_metrics.py` |
| Class LCOM4 (1 = cohesive) | every one of the 8 classes with behaviour = **1**; the 9 above 1 are settings and request schemas (see [Cohesion](#cohesion-lcom)) | 1 | `scripts/design_metrics.py` |
| Module LCOM4 | 57 of 76 modules = **1**, mean 1.41, median 1, max 5 | 1 | `scripts/design_metrics.py` |
| Cycles between packages | **0** | 0 | `scripts/design_metrics.py` |
| Package dependencies against stability | **0** | 0 | `scripts/design_metrics.py` |
| Line coverage | 98 % | 75 % | pytest-cov (`backend-test`) |

The two functions over 6 are `find_cycle` (9, `services/task_graph.py`: a depth-first search
written as one nested `visit`, so the loop path can be returned as found) and
`sign_in_with_google` (7, `services/google_auth.py`: the link-or-create rules for a Google
account). Both are under the CI limit and DPy reports neither as a complex method.

## Cohesion (LCOM)

> *Cohesion refers to the degree to which the elements inside a module belong together.*

The lecture measures cohesion with **LCOM** (lack of cohesion in methods): methods that share
fields belong together. We use **LCOM4**, the number of groups of methods that share no attribute
and don't call each other. 1 means one group (cohesive); 2 or more means the class could be split
into that many unrelated parts. For a module, the same count runs over its top-level functions and
classes, linked by a shared module-level name or by one using the other.

**Classes.** 17 classes have two or more methods.

| Classes | LCOM4 | Why |
|---|---|---|
| `StudentChecklist`, `SmtpEmailSender`, `OpenRouterClient`, `ModelAnswerer`, `CannedAnswerer`, `PhotonAddressSearch`, `WeeklySummary`, `_StudentGuide` | **1** | Every class that holds behaviour is one group |
| `PlaceIn` 4, `SignupRequest` 4, `ConsulateIn` 3, `OpeningHours`, `TaskIn`, `ForgotPasswordRequest`, `EmergencyContactIn`, `ProblemReportIn` 2 | 2-4 | Pydantic request schemas: each `@field_validator` checks one field and never reads another, so each validator is its own group. That is the right design for validation, not low cohesion |
| `Settings` | 5 | One field per environment variable. Kept as one class on purpose (justified in [design-smells.md](smells/design-smells.md)): it is the single place settings are read |

**Modules.** 57 of the 76 modules with two or more functions score 1. The rest are one concept
whose operations each go to the database for their own rows, so they share imported models rather
than module-level names, which LCOM4 cannot see:

| Module | LCOM4 | What it holds |
|---|---|---|
| `services/organisations` | 5 | Invite checks and acceptance, organisation membership (54 lines; justified in [design-smells.md](smells/design-smells.md)) |
| `services/admin_assistant`, `notification_settings`, `weekly_summary_rules` | 4 | The A7 monitor's operations; a student's three switches and unsubscribe; the weekly summary's date rules |
| `services/assistant`, `checklist_rules`, `api/deps` | 3 | The ask flow; the per-task checklist rules; the four access levels |

DPy, which the smell reports use, measures LCOM differently (0 to 1, 1 worst) and treats a module
as a class. It gives every route module LCOM 1 because handlers share no state; those readings
are justified in [design-smells.md](smells/design-smells.md) ("Low-cohesion readings").

**Refactored in #199: `services/assistant.py`.** It held two responsibilities that change for
different reasons: the conversation flow (SIN refusal, daily limit, guardrails, saving messages)
and the fixed answers to the four starter questions with the tasks and places they cite. The
starter answers moved to [`services/canned_answers.py`](../backend/app/services/canned_answers.py)
unchanged, so editing an answer's wording no longer touches the ask flow:

| | Before | After |
|---|---|---|
| `services/assistant.py` | 248 lines | 153 lines |
| `services/canned_answers.py` | | 108 lines, LCOM4 **1** |

`assistant.py` still reads 3: the ask flow, `AssistantUnavailable` (an exception defined there and
raised by `answerers.py`) and `start_new_conversation`, which only shares imported models with
the rest. All three are about the conversation, so we stop there. The 237 assistant tests passed
before and after the move with only their import lines changed.

**Refactored in #199: `core/security.py`.** One module held three unrelated facets: password
hashing (Argon2), one-time tokens for emailed links, and signed access tokens (JWT). They share no
code or state, and each changes for its own reason (a new hashing profile, a new link type, a new
token claim). They are now three modules, moved unchanged; the 15 files that used them only changed
their import line, and all 1,546 backend tests passed before and after:

| | Before | After |
|---|---|---|
| `core/security.py` | 72 lines, LCOM4 **4** | removed |
| [`core/passwords.py`](../backend/app/core/passwords.py) | | `hash_password`, `verify_password`; LCOM4 **1** |
| [`core/jwt_tokens.py`](../backend/app/core/jwt_tokens.py) | | `create_access_token`, `decode_token`; LCOM4 **1** |
| [`core/url_tokens.py`](../backend/app/core/url_tokens.py) | | `generate_url_token`, `hash_token`, `new_token`; LCOM4 **1** |

`url_tokens` read 2 at first because its two functions never call each other: one makes a token,
the other hashes it for storage. #176 added `new_token()`, which returns both, so the module now
reads 1.

## Coupling

> *The degree to which two modules are connected to each other.*

### Coupling types

From worst to best, as in the lecture:

| Type | In the backend |
|---|---|
| **Content** (one module uses another's internal data) | None. No module imports or calls another module's `_private` names (checked with `grep`), and handlers reach the database only through services |
| **Common** (shared writable global data) | None. There are no `global` statements in `app/`. The only module-level cache is `@lru_cache` on `get_settings()`, which is read-only |
| **External** (dependence on an outside protocol or device) | Each outside system is behind one module: SMTP (`services/email.py`), OpenRouter (`services/openrouter.py`), Google OAuth (`services/google_auth.py`), Photon address search (`services/address_search.py`), Argon2 (`core/passwords.py`) and JWT (`core/jwt_tokens.py`). Four of them also sit behind a `Protocol`, so the rest of the code never sees the protocol |
| **Control** (a what-to-do flag) | None in services. `decode_token(token, expected_type)` takes the token type as data to compare against, not as a branch selector, and `build_answerer(settings)` reads `LLM_PROVIDER` once at the composition root |
| **Stamp** (a whole structure passed when part is used) | Present, on purpose: `SmtpEmailSender(settings)` and `build_answerer(settings)` take the whole `Settings` and read only their own fields. They are the factories that read configuration, so passing `Settings` keeps their signatures stable when a setting is added |
| **Data** (only what is used, as parameters) | The norm. Handlers pass a schema and the user; services return schemas or plain values, e.g. `find_cycle(graph) -> list[str] | None`, `deadline_state(due, today)` |

### Package coupling (ADP, SDP, SAP)

Ca = modules outside the package that import it (afferent), Ce = modules outside it that it
imports (efferent), instability **I = Ce / (Ca + Ce)**, abstractness **A = abstract types / all
types**, distance from the main sequence **D = |A + I - 1|**.

| Package | Modules | Ca | Ce | I | A | D | Depends on |
|---|---|---|---|---|---|---|---|
| `core` | 8 | 55 | 0 | 0.00 | 0.00 | 1.00 | nothing |
| `models` | 21 | 48 | 2 | 0.04 | 0.00 (0 / 29) | 0.96 | `core` |
| `schemas` | 21 | 54 | 3 | 0.05 | 0.00 (0 / 113) | 0.95 | `core`, `models` |
| `services` | 57 | 31 | 25 | 0.45 | 0.05 (4 / 87) | 0.51 | `core`, `models`, `schemas` |
| `api` | 33 | 1 | 59 | 0.98 | 0.00 | 0.02 | `core`, `models`, `schemas`, `services` |
| `jobs`, `seed`, `main` | 2, 4, 1 | 0 | 5, 7, 3 | 1.00 | 0.00 | 0.00 | `core`, `services` (and `models`, `api`) |

- **Acyclic Dependencies Principle: followed.** The package graph has no cycles:
  `core` ← `models` ← `schemas` ← `services` ← `api` ← `main`.
- **Stable Dependencies Principle: followed.** Every dependency points to a package with lower
  instability (e.g. `api` 0.98 → `services` 0.45 → `schemas` 0.05 → `core` 0.00).
- **Stable Abstractions Principle: partly, by design.** `core`, `models` and `schemas` are the most
  stable packages and are fully concrete, so they sit at D ≈ 1, the lecture's "zone of pain"
  (stable and hard to change). We accept this for these three because of what they hold: table
  definitions, the API contract and settings. They are data declarations with no behaviour to
  substitute; an interface in front of a Pydantic schema or an ORM table would add a type without
  adding a second implementation. They change only through a migration or an MR that updates the
  frontend contract with them (CLAUDE.md §2a), which is the slow, deliberate change rate the
  zone of pain describes. Where behaviour *is* stable and widely used, it is abstract: the four
  `Protocol`s in `services` (below).

## Object-oriented principles

| Principle | Where |
|---|---|
| **Abstraction** | `Protocol`s name what a collaborator does, not how: `EmailSender.send`, `Answerer.answer`, `ChatModel`, `AddressSearch`. A service sees "send this email", never SMTP |
| **Encapsulation** | Secrets never leave their module in plain form: passwords and emailed tokens are stored as hashes (`core/passwords.py` `hash_password`, `core/url_tokens.py` `hash_token`), refresh tokens as hashes, the student's address encrypted with Fernet (#15). `_create_jwt` is private; callers get `create_access_token` and `decode_token` |
| **Modularization** | The layered packages above; one service module per domain area (`checklist`, `deadlines`, `task_graph`, `guides`, `visit_pack`, `admin_*`), each with its own domain errors |
| **Hierarchy** | Real IS-A families only: the four `GoogleSignInError` subclasses, `DependencyCycleError(SeedError)`, the 28 models under `Base`, and response schemas that extend their parent (a task page is a checklist row plus details). Everything else uses composition, e.g. `CannedAnswerer` wraps another answerer |

## SOLID

### Single responsibility

> *A module should have one, and only one, reason to change.*

Handlers only translate HTTP. Business rules live in services, which raise domain errors and
never import FastAPI ([`api/v1/onboarding.py`](../backend/app/api/v1/onboarding.py)):

```python
@router.patch("", response_model=OnboardingState)
async def save_onboarding(body: OnboardingUpdate, user: VerifiedUser, db: Db) -> OnboardingState:
    try:
        return await service.save_answers(db, user, body.answers, body.current_step)
    except service.InvalidAnswer as error:
        raise unprocessable(error) from error
```

A change to the onboarding rules touches `services/onboarding.py`; a change to the status code
touches the handler. The #199 split of `canned_answers.py` out of `assistant.py` (above) applies
the same rule inside the service layer.

### Open/closed

> *Open for extension, closed for modification. Define interface, extend implementation.*

`CannedAnswerer` answers the starter questions and hands everything else to any other `Answerer`
([`services/canned_answers.py`](../backend/app/services/canned_answers.py)):

```python
class CannedAnswerer:
    def __init__(self, otherwise: Answerer | None = None) -> None:
        self._otherwise = otherwise

    async def answer(self, db: AsyncSession, user: User, question: str) -> Answer:
        canned = canned_answer_for(question)
        if canned is None:
            if self._otherwise is not None:
                return await self._otherwise.answer(db, user, question)
            return Answer(FALLBACK_ANSWER)
        ...
```

The keyword answerer and the language-model answerer (#47) are separate classes plugged in with
`CannedAnswerer(otherwise=...)` in `build_answerer`, and `ask()` only knows the `Answerer`
protocol. Adding a provider is one new class and one branch in `build_answerer`; neither `ask()`
nor `CannedAnswerer` changes.

### Liskov substitution

> *A subclass must be replaceable where its super class is referenced.*

The tests swap every outside system for a stand-in through FastAPI's `dependency_overrides`, and
the routes and services run unchanged ([`tests/conftest.py`](../backend/tests/conftest.py)):

```python
app.dependency_overrides[get_db] = override_get_db
app.dependency_overrides[get_email_sender] = lambda: outbox
app.dependency_overrides[get_answerer] = lambda: CannedAnswerer(otherwise=KeywordAnswerer())
app.dependency_overrides[get_address_search] = NoAddressSearch
```

The same holds for the exception hierarchy. The Google callback catches the base class and reads
`code`, which each subclass overrides, so any new failure type works without touching the handler
([`api/v1/auth.py`](../backend/app/api/v1/auth.py)):

```python
except google_service.GoogleSignInError as exc:
    failed = RedirectResponse(f"/{origin}?google_error={exc.code}", status.HTTP_302_FOUND)
```

### Interface segregation

> *Clients should not be forced to depend upon interfaces that they do not need.*

- Each `Protocol` has one method (`send`, `answer`, `suggest`, `chat`), so a fake implements
  only that.
- A route asks for exactly the access it needs ([`api/deps.py`](../backend/app/api/deps.py)):
  `OptionalUser` (signed in or not), `CurrentUser` (401), `VerifiedUser` (also 403 until the email
  is verified) and `AdminUser` (403 for students). The unsubscribe link takes none of them.
- Request schemas are per operation (`SignupRequest`, `ForgotPasswordRequest`, `PlaceIn`, ...)
  rather than one model with optional fields for every use.

### Dependency inversion

> *Abstractions should not depend on details. Details should depend on abstractions.*

Services depend on a `Protocol`; the concrete class is picked in one factory that FastAPI injects
([`services/email.py`](../backend/app/services/email.py)):

```python
class EmailSender(Protocol):
    async def send(self, email: OutgoingEmail) -> None: ...


def get_email_sender() -> EmailSender:
    """FastAPI dependency; tests override it with an in-memory outbox."""
    settings = get_settings()
    return SmtpEmailSender(settings) if settings.smtp_host else DisabledEmailSender()
```

`get_answerer` (`Answerer`), `get_address_search` (`AddressSearch`) and the `ChatModel` passed to
`ModelAnswerer` follow the same pattern, and the database session arrives the same way
(`Annotated[AsyncSession, Depends(get_db)]`), never as a module-level engine.

## Known trade-offs: accepted and justified on purpose

Two findings were fixed in #199 (the `canned_answers` and `core/security` splits above). Every other
reading that is not ideal is listed here with the reason we keep it:

| # | Principle | Finding | Metric | Why it is accepted |
|---|---|---|---|---|
| 1 | Stable abstractions | `core`, `models`, `schemas` are stable but fully concrete (zone of pain) | D = 1.00, 0.96, 0.95 | They hold settings, tables and API shapes with no behaviour to swap; interfaces with one implementation would themselves be a design smell. They change only through a migration or a contract update, so stability is intended |
| 2 | Cohesion | `Settings` | LCOM4 5 | The single place environment variables are read; splitting it would rename the variables `docker-compose.yml` and the VM's `.env` rely on |
| 3 | Coupling (stamp) | `SmtpEmailSender(settings)` and `build_answerer(settings)` take the whole `Settings` | 2 factories | They are the factories that read configuration; stamp coupling is the lecture's second-best type, and the signatures stay stable when a setting is added |
| 4 | Cohesion | Pydantic request schemas (`PlaceIn`, `SignupRequest`, `ConsulateIn` and 5 more) | LCOM4 2-4 | Each validator checks one field and never reads another, which is correct validation design; the metric reads it as low cohesion |
| 5 | Cohesion | `services/organisations.py` | LCOM4 5 | 54 lines about one concept, organisation invites and membership (also justified in [design-smells.md](smells/design-smells.md)) |
| 6 | Cohesion | `admin_assistant`, `notification_settings`, `weekly_summary_rules` | LCOM4 4 | One feature each; the functions work on the same tables through imported models, which LCOM4 cannot see. Splitting would scatter one feature across files |
| 7 | Cohesion | `checklist_rules`, `api/deps` | LCOM4 3 | The per-task checklist rules and the four access levels: one concept each, made of independent functions |
| 8 | Cohesion | `services/assistant.py` after the #199 split | LCOM4 3 | The remaining groups (ask flow, `AssistantUnavailable`, `start_new_conversation`) all belong to the conversation |
| 9 | Cohesion | `core/url_tokens.py` after the #199 split | LCOM4 2 | One function makes a token, the other hashes it for storage; callers always use them together |
| 10 | Simple methods | `find_cycle` | complexity 9 | Under the CI limit of 10 and not flagged by DPy; the recursion is clearer in one place than spread over helpers that share `path` and `on_path` |
| 11 | Simple methods | `sign_in_with_google` | complexity 7 | Under the CI limit of 10 and not flagged by DPy; it holds the link-or-create rules for a Google account in one place |

## Reproducing the numbers

From `backend/`, with the dev dependencies installed:

```sh
# packages (Ca, Ce, I, A, D), package cycles, class and module LCOM4, function length
python scripts/design_metrics.py .
python scripts/design_metrics.py . --json   # every class and module, for the tables above

# cyclomatic complexity of every function (each one is reported with its value)
ruff check app --select C901 --config 'lint.mccabe.max-complexity=0' --output-format json

# layering checks
grep -rl fastapi app/services                       # nothing
grep -rnE "select\(|db\.execute|db\.scalar" app/api  # nothing
grep -rn "^from app.api" app/services app/models app/schemas app/core  # nothing
```

[`scripts/design_metrics.py`](../backend/scripts/design_metrics.py) uses only the standard
library (`ast`), like `scripts/check_doc_links.py`. DPy's own LCOM values are in the
`backend-smells` CI job's artifact and the [smell reports](smells/design-smells.md).
