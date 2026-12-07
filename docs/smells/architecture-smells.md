# Architecture smells (#178)

What DPy reports as architecture smells in `backend/app`, and why we keep all of them. The
row-by-row list with DPy's full output is [architecture-smells.csv](architecture-smells.csv).
Design and implementation smells are in [design-smells.md](design-smells.md) and
[implementation-smells.md](implementation-smells.md).

## How it was measured

[DPy](https://www.designite-tools.com/products-dpy) 1.8.0, run locally from `backend/` on
25 Nov 2026 on `develop` (`eb87ca8`, after #176, #177 and the SIN guide updates):

```bash
DPy analyze -i app -o dpy-out        # DPy.exe on Windows; see dpy-out/app_arch_smells.json
```

CI's `backend-smells` job runs DPy 0.0.7, which has no architecture analysis, so these smells
appear only in a local 1.8.0 run.

## Summary

| Package | Smell | LCC | Independent groups | Status |
|---|---|---|---|---|
| `app.api.v1` | Feature concentration | 0.73 | 11 | justified |
| `app.schemas` | Feature concentration | 0.82 | 9 | justified |
| `app.services` | Feature concentration | 0.41 | 9 | justified |
| `app.core` | Feature concentration | 0.60 | 3 | justified |
| **Total** | | | | **4 justified, 0 fixed** |

These are the only architecture smells DPy reports. The count was 4 before and after every #176
and #177 commit. DPy found no cyclic dependency, god component, dense structure, unstable
dependency, scattered functionality or ambiguous interface.

## What DPy measures

DPy treats each package as a component and links two modules in it when one uses the other.
**LCC** (Lack of Component Cohesion) is roughly the share of the package's modules that sit in
separate, unconnected groups: 0 means everything is connected, 1 means nothing is. A package
whose modules fall into more than one group "realizes more than one concern" and is flagged as
**Feature concentration**.

## Why it is reported: we organise by layer

The backend follows **thin handlers → services → models** (CLAUDE.md §9). Each layer is a
package, and each feature has one module per layer:

```text
app/api/v1/emergency.py      route: parses the request, maps errors to HTTP
app/services/emergency.py    business rules: which contacts, which consulate
app/schemas/emergency.py     the response contract the web app codes against
app/models/...               tables
```

So `api/v1` holds the emergency, checklist, auth, onboarding... routes side by side, and they do
not use each other: the emergency page has no reason to call the onboarding route. DPy reads
that independence as low cohesion. For us it is **low coupling between features**: a change to
one feature's route, contract or rules cannot reach another feature's code.

Where modules in a layer *do* belong together, DPy already puts them in one group:

```python
# app/api/v1/checklist.py, task_page.py and guides.py all map the same service errors
from app.api.v1.errors import checklist_http_errors

# app/api/v1/admin.py: admin sign-in gives the same generic errors as student sign-in
from app.api.v1.auth import INVALID_CREDENTIALS, TOO_MANY_ATTEMPTS, DbSession
```

`app.services` has the lowest LCC (0.41) because one group holds everything that shares the
checklist rules: task graph, checklist, task page, guides, onboarding and the assistant, which
reads the checklist to answer questions. The other groups (auth, email, sessions, password reset,
emergency, organisations, profile, consulate admin) are separate concerns with no reason to
share code.

## Why each instance is justified

### `app.api.v1` (LCC 0.73)

One thin router per feature, mounted under `/api/v1`. Routes should delegate to services, not
call each other, so most routers stand alone. Coupled routers (the checklist group, admin and
auth) share real behaviour, shown above.

### `app.schemas` (LCC 0.82)

One Pydantic module per feature: the request and response contract for that screen. They are
kept apart on purpose, so changing the checklist's response cannot break the emergency page's
offline cache. Schemas that belong together already share (`checklist` and `guides`;
`admin_consulates` and `emergency`, which both describe a consulate).

### `app.services` (LCC 0.41)

Business logic per feature, explained above: the related services already form one large group,
and the remaining groups are separate concerns.

### `app.core` (LCC 0.60)

Shared infrastructure that the rest of the app uses, not code that uses each other:

| Module | Group | Used by |
|---|---|---|
| `config`, `db`, `security` | one group (`db` and `security` read `config`) | most of the app |
| `clock` (`utcnow()`) | alone | about 13 modules in `api`, `models`, `services` and `seed` |
| `countries` (`COUNTRY_CODES`) | alone | `schemas/admin_consulates` and `services/onboarding` |

Moving `clock` and `countries` out of `core` would probably clear this one smell, but both are
used by more than one layer. Putting either inside a single layer would make other layers import
from it, which is worse design, done only to satisfy the metric.

## Alternative considered: organise by feature

The real fix for Feature concentration is to group by feature instead of by layer:

```text
now                              after
app/api/v1/emergency.py          app/emergency/routes.py
app/schemas/emergency.py   ->    app/emergency/schemas.py
app/services/emergency.py        app/emergency/service.py
```

We decided against it:

1. **It would trade this smell for others.** Features do use each other: the checklist uses the
   task page, the assistant reads the checklist, onboarding and places, and guides update task
   status. Feature packages that import each other risk **Cyclic dependency**, **Hub-like** or
   **Dense structure** smells, which are worse than the current one. In #176, moving code to
   clear Feature envy only moved the smell elsewhere ([design-smells.md](design-smells.md)).
2. **The layers are our design story.** Thin handlers, services free of FastAPI types, and
   explicit schemas are how the backend follows single responsibility and keeps coupling low.
   The independent groups DPy lists are evidence of that.
3. **Cost and risk.** Almost every file in `app/`, every import, `alembic/env.py`, the seed
   loader and nearly every test would change, for no change in behaviour, and it would conflict
   with every open merge request.

## Second pass (#202), 3 Dec 2026: manual review

DPy 0.0.7 (CI) has no architecture analysis, and the local 1.8.0 download is now quarantined by
Windows Defender, so the four rows above could not be re-measured. They are kept as they are. We
reviewed the layering by hand instead and found two violations, plus one duplication. All three
are fixed:

| Finding | Fix |
|---|---|
| `api/v1/admin_schools.py` and `api/v1/admin_organisations.py` queried, stamped and committed in the route handlers, skipping the service layer | Logic moved to `services/admin_schools.py` and `services/admin_organisations.py`, which raise domain errors; the handlers only map them (`e37d7eb`) |
| The same slug code was copied into three admin services | One `services/slugs.py` (`1dee4b2` → `46d202f`) |

After the fix, the only database access left in `app.api` is `deps.py` loading the signed-in user.
The details are in [design-smells.md](design-smells.md#second-pass-202-dpy-007-in-ci-3-dec-2026).

## Third pass (#177), 4 Dec 2026: DPy 1.8.0

DPy 1.8.0 ran again locally on `develop` `e57c00d`. It still reports Feature concentration for
`app.api.v1`, `app.schemas` and `app.core`. For `app.services` it is no longer reported after
`df0d9e7`: the long-statement fixes
([implementation-smells.md](implementation-smells.md#third-pass-177-dpy-180-long-statements-4-dec-2026))
added `services/email_tokens.py` and a shared sign-out in `sessions.py`, which connect the auth
services to the rest, so DPy finds one connected group. That is a side effect, not a change of
design: the package is still organised by layer, as above.

1.8.0 also reports one smell the first pass didn't: **God component** for `app.services`, which
now holds 51 classes (DPy's limit is 30), mostly the small domain errors and the Protocol
implementations. It was listed as `open` (justified in the fourth pass, below) in [architecture-smells.csv](architecture-smells.csv):
splitting the package into feature subpackages changes most imports in the backend, so it needs
a team decision and its own merge request.

## Current CSV (#202), 7 Dec 2026: rebuilt from one DPy 1.8.0 run

DPy 1.8.0 (licensed) ran on `develop` `094c514` on 6 Dec, after #199 and #202, and again on
7 Dec on `develop` `7632d5f` (after #176 and #177: !152, !154, !155, !156) merged with !153, with
the command above. [architecture-smells.csv](architecture-smells.csv) holds exactly what the
7 Dec run reports, plus the `app.services` Feature concentration row kept as "no longer reported
(df0d9e7)". Between the two runs only the `app.schemas` LCC changed (0.65 → 0.62):

| Package | Smell | LCC | Independent groups | Status |
|---|---|---|---|---|
| `app.api.v1` | Feature concentration | 0.48 | 13 | justified |
| `app.schemas` | Feature concentration | 0.62 | 13 | justified |
| `app.core` | Feature concentration | 0.71 | 5 | justified |
| `app.services` | God component | | 54 classes | justified |

- **`app.api.v1`:** cohesion went up (LCC 0.73 → 0.48). The student and admin handlers now share
  `errors.py` (`checklist_http_errors`, `unprocessable`, #202), so most of them form one group.
- **`app.core`:** #199 split `core/security.py` into `passwords`, `url_tokens` and `jwt_tokens`,
  which change for different reasons, so DPy now lists them as separate groups. That separation
  is the point of the split.
- **`app.schemas`:** new schema modules (address, feedback, notifications, reports) since the first
  pass; each screen's contract is still its own module. On 7 Dec the LCC went down from 0.65 to
  0.62 because #176 moved the phone and website rules into `schemas/validators.py`
  (`DialablePhone`, `HttpsUrl`), which joins `admin_places`, `admin_consulates` and `emergency`
  into one group.
- **`app.services` God component: justified (6 Dec 2026).** 54 classes, up from 51, after #199
  and #202 split modules out (`canned_answers`, `admin_schools`, `admin_organisations`). DPy
  counts classes, not responsibilities. Most of them are small domain errors, one per failure,
  each defined next to the service that raises it and mapped to an HTTP status code in the
  handler. Most of the rest are frozen value types. About a dozen carry behaviour, and most of
  those implement the `Answerer`, `EmailSender`, `AddressSearch` and `ChatModel` Protocols. Each
  module is one feature's service, so a change still touches one file. Splitting the package
  into feature subpackages would change most imports in the backend, for no change in
  behaviour or coupling, so the team kept one services layer, consistent with the layering
  above.

The 1.8.0 run on all of `backend/` (instead of `-i app`) also flags `alembic.versions` and
`tests`; those are outside the reports' scope.

## Re-running

After adding a feature, run DPy 1.8.0 as above and compare `dpy-out/app_arch_smells.json` with
[architecture-smells.csv](architecture-smells.csv). A new module joining an existing package
usually only changes the LCC value. Look closely at anything new: a cyclic dependency between
packages, or a new package flagged for Feature concentration.
