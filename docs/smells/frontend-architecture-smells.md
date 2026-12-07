# Frontend architecture smells (#181)

What the frontend smell scan reports as architecture smells in `frontend/src`, and how each one was
fixed. The row-by-row list is [frontend-architecture-smells.csv](frontend-architecture-smells.csv).
Design and implementation smells are in [frontend-design-smells.md](frontend-design-smells.md) and
[frontend-implementation-smells.md](frontend-implementation-smells.md). The backend's reports are
[architecture-smells.md](architecture-smells.md) and the pages it links to.

## How it was measured

There is no DPy for JavaScript, so architecture smells come from
[dependency-cruiser](https://github.com/sverweij/dependency-cruiser) with the rules in
`frontend/.dependency-cruiser.cjs`. `frontend/scripts/smell-report.js` turns its output into DPy's
smell names. Run it from `frontend/`:

```bash
npm run smells        # scan; the CSVs are written to frontend/smells-out/
```

The baseline was taken on `develop` on 30 Nov 2026 (#182). The numbers on this page are from
4 Dec 2026, on `feature/task-181/unstable-dependencies` (`8dad888`, !147). CI's `frontend-smells`
job runs the same scan on every pipeline. Tests and test helpers (`*.test.*`, `src/test/`) are
left out.

| Smell | Rule |
|---|---|
| Layer violation | Screens import `src/api/index.js` (or `src/admin-api/index.js`), never a `mock*` or `http*` client directly. `api/` never imports `pages/`, `components/` or `hooks/`. `components/` never imports `pages/`. `utils/`, `validation/` and `data/` import no screens, API or session |
| Cyclic dependency | Two folders that import each other |
| Unstable dependency | A folder depends on a less stable folder |
| God component | A folder with more than 30 modules (DPy: more than 30 classes) |

## Summary

| Architecture smell | Baseline | Now | Fixed | Justified |
|---|---|---|---|---|
| Layer violation | 9 | 0 | 9 | |
| God component | 3 | 0 | 3 | |
| Cyclic dependency | 1 | 0 | 1 | |
| Unstable dependency | 5 | 0 | 5 | |
| **Total** | **18** | **0** | **18** | **0** |

Three more Unstable dependency rows appeared during #180 and #181 and then stopped being reported:
`validation` -> `emergency` (#180), and `auth` -> `api` and `components` -> `api` (#181). Folder
instability shifted as code moved, so they dropped off. They were not fixed, so they are not
counted above.

## Coupling metrics

dependency-cruiser counts, for each folder, the imports that cross its boundary:

- **Ca** (afferent coupling): imports into the folder from other folders.
- **Ce** (efferent coupling): imports from the folder into other folders.
- **Instability** I = Ce / (Ca + Ce): 0 means everything depends on the folder and it depends on
  nothing (stable); 1 means the reverse.

The Stable Dependencies Principle says a folder should only depend on folders at least as stable
as itself (lower or equal I). Unstable dependency is a break of that rule.

| Folder | Role | Modules | Ca | Ce | I |
|---|---|---|---|---|---|
| `src/utils` | Dates, time units, hours, task statuses, option lists, storage | 10 | 72 | 0 | 0.00 |
| `src/data` | Fixed emergency numbers (and the countries list, JSON) | 1 | 2 | 0 | 0.00 |
| `src/onboarding` | The five onboarding questions, in order | 1 | 4 | 0 | 0.00 |
| `src/guides` | Guide engine rules (branching), shared by the mock and the guide page | 1 | 1 | 0 | 0.00 |
| `src/components` | Shared presentational parts | 17 | 71 | 6 | 0.08 |
| `src/admin` | Admin helpers and shared admin parts | 10 | 39 | 5 | 0.11 |
| `src/validation` | Form rules, the same as the backend's | 11 | 29 | 6 | 0.17 |
| `src/api` | Student API clients (mock and real) and the switch | 30 | 94 | 24 | 0.20 |
| `src/ask` | The Ask screen's parts | 6 | 4 | 1 | 0.20 |
| `src/auth` | Session, sign-in UI, route guards | 8 | 20 | 10 | 0.33 |
| `src/checklist` | Checklist rules (groups, deadlines, places, visit pack) | 4 | 13 | 8 | 0.38 |
| `src/emergency` | The offline copy of the emergency numbers | 1 | 1 | 1 | 0.50 |
| `src/hooks` | Data hooks | 7 | 8 | 13 | 0.62 |
| `src/task` | The task page's parts | 10 | 11 | 18 | 0.62 |
| `src/admin-api` | Admin API clients and the switch | 21 | 19 | 64 | 0.77 |
| `src/profile` | Edit my answers and address parts | 3 | 3 | 12 | 0.80 |
| `src/admin-pages` | Admin screens | 26 | 20 | 97 | 0.83 |
| `src/pages` | Student screens | 19 | 21 | 121 | 0.85 |
| `src/pages/guide` | The guide player | 2 | 1 | 10 | 0.91 |
| `src/pages/onboarding` | Onboarding screens | 7 | 1 | 12 | 0.92 |

The table reads as the layering we want. Pure helpers (`utils`, `data`), shared parts
(`components`) and rules (`validation`, `admin`) are stable at the top. Clients (`api`) sit in
the middle. Screens (`pages`, `admin-pages`) are at the bottom: they depend on everything and
nothing depends on them, so they are the cheapest code to change. There are no folder cycles, and
no folder is over 30 modules. `src/api` is at 30, so a new student client needs room made first.

## What was fixed

### Layer violation (9): screens reach clients only through the index (`497e976`)

Seven admin screens imported an `http*AdminApi.js` client directly, and `App.jsx` and
`MockGooglePage.jsx` imported `mockAuthApi.js`. Those screens were tied to one implementation, so
`VITE_USE_MOCK_API` could not switch them. The index now also exports the contract constants those
screens needed, so every screen imports clients and constants from `src/api/index.js` or
`src/admin-api/index.js`:

```js
// frontend/src/api/index.js
export const authApi = useMock ? mockAuthApi : httpAuthApi;
...
// #181: the contract constants screens need, so they never import a client file directly.
export { MOCK_GOOGLE_ACCOUNTS, MOCK_GOOGLE_PATH } from './mockAuthApi';
```

### God component (3): admin code in its own folders (`2ada31d`, `3f3966a`, `541aa8b`)

| Folder | Before | After | Change |
|---|---|---|---|
| `src/api` | 47 | 27 | The 20 admin clients moved to `src/admin-api` (`2ada31d`) |
| `src/pages` | 47 | 28 | The 19 admin screens moved to `src/admin-pages` (`3f3966a`) |
| `src/components` | 36 | 28 | The Ask parts moved to `src/ask` (`541aa8b`) and the admin components to `src/admin-pages` (`3f3966a`) |

Student and admin code change for different reasons and are used by different people, so they
now live apart. Later work changed the counts again (see the metrics table): `src/api` is at 30
after #179 split two oversized mocks, and `src/components` is at 17 after the moves below.

### Cyclic dependency (1) and Unstable dependency (3): `src/components` imports only `src/utils` (`33fc84b`, `51831e7`)

`src/components` (I 0.20) imported `src/auth` (0.25), `src/hooks` (0.63) and `src/checklist`
(0.29), and `src/auth` imported `src/components` back. Shared parts depended on feature code, so
a change to sign-in or the checklist rules could break a generic button.

- `33fc84b` moved `GoogleButton`, `VerifyEmailBanner` and the resend hooks
  (`useResendVerification`, `useCooldown`) to `src/auth`. `AppLayout` now gets the verify banner
  as a prop from `App.jsx`, so it doesn't import the session. That ends the cycle and the
  `components` -> `auth` and `components` -> `hooks` rows.
- `51831e7` moved the parts that use the API or the checklist rules (`TaskRow`, `ChecklistGroup`,
  `NextStepToast`, `StatusSelector`, `PlaceDetails`, `TaskFeedback`, `ReportProblem`,
  `AddTaskDialog`) to `src/task`, and `ProfileAddress` to `src/profile`. The contact link helpers
  moved to `src/utils` and the fixed emergency numbers to `src/data`. That ends the
  `components` -> `checklist` row.

`src/components` is now the most stable folder after the pure ones (0.08), and only
`src/auth` -> `src/components` (`TextField`, `Loader`) is left between the two.

### Unstable dependency (2): shared lists and rules moved to `src/utils` (`fd35d99`, `8dad888`)

These two were justified at first, then fixed in !147.

**`src/admin` -> `src/validation`** (I 0.114 vs 0.114: flagged by 0.0007, so any new import could
flip it). `admin/places.js` and `admin/reports.js` read the place types and report reasons that
the student forms validate against. `fd35d99` moved both lists to `src/utils/choices.js`.
`src/validation` imports and re-exports them, so the forms didn't change:

```js
// frontend/src/admin/places.js
import { PLACE_TYPES } from '../utils/choices';   // was '../validation/place'
```

**`src/api` -> `src/checklist`** (0.20 vs 0.27). The mock checklist API reused the checklist
rules (due dates, finished statuses, a place's hours on a day), so it behaves like the backend.
`8dad888` moved those to `src/utils`:

- `addDays` and `daysBetween` to `utils/dates.js`.
- `STATUSES` and `isFinished` to `utils/taskStatus.js`.
- `dayHours` and the weekday keys to `utils/hours.js`.

`src/checklist` re-exports them, so the screens and tests didn't change. `checklist/places.js` now
takes its weekday keys from `utils/hours.js` instead of keeping its own copy.

Afterwards `src/validation` went from 0.11 to 0.17 and `src/checklist` from 0.27 to 0.38. The
folders that depend on them (`api` 0.20; `task` and `hooks` 0.62) are still less stable, so no new
row appeared. All 1449 tests passed unchanged after each commit.

## How we checked that nothing broke

Every fix here moves files or changes imports; no behaviour changes. After each commit:

- `npm run lint`, `npm test` and `npm run build` passed, with every test unchanged.
- `npm run smells` was rerun and compared with the run before. A move must not add a smell
  anywhere else (a new unstable dependency, a folder over 30 modules, a cycle).

Each commit is listed as refactor-only in [../tdd.md](../tdd.md).

## Re-running

```bash
npm run smells        # print the counts; the CSVs go to frontend/smells-out/
npm run smells:docs   # the same, but update docs/smells/frontend-*-smells.csv
```

`smells:docs` keeps each row's status and justification (a row is matched by smell, file and
function), but it only writes the smells it still finds. Add the fixed rows back by hand after
running it.

When adding a feature:

- Put shared, framework-free helpers in `src/utils`. It imports nothing else of ours, so anything
  may depend on it.
- Keep `src/components` generic. Feature parts belong in the feature's folder.
- Import clients only from `src/api/index.js` or `src/admin-api/index.js`.
- Check the module count before adding a file to `src/api` (30) or `src/pages`/`src/admin-pages`.
