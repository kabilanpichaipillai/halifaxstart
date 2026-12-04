# Frontend design smells (#179)

What the frontend smell scan reports as design smells in `frontend/src`, what we fixed, and why
we keep the rest. The row-by-row list, with the fixing commit or a justification for every
instance, is [frontend-design-smells.csv](frontend-design-smells.csv). Architecture and
implementation smells are in [frontend-architecture-smells.md](frontend-architecture-smells.md)
and [frontend-implementation-smells.md](frontend-implementation-smells.md). The backend's report is
[design-smells.md](design-smells.md).

## How it was measured

Three npm tools, with `frontend/scripts/smell-report.js` giving each finding DPy's smell name:

| Design smell | Tool | Rule |
|---|---|---|
| Duplicate abstraction | [jscpd](https://github.com/kucherenko/jscpd) (`frontend/.jscpd.json`) | A copied block of 6+ lines / 70+ tokens, or two identical functions |
| Insufficient modularization | ESLint `max-lines` (`frontend/eslint.smells.config.js`) | A file over 300 lines, not counting blank lines and comments |
| Hub-like modularization | [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) (`frontend/.dependency-cruiser.cjs`) | A module used by 10+ of our modules that also uses 10+ |
| Cyclic-dependent modularization, Unutilized abstraction | dependency-cruiser | A module in an import cycle; a module nothing imports |

```bash
npm run smells        # from frontend/
```

The baseline was taken on `develop` on 30 Nov 2026 (#182). The numbers on this page are from
4 Dec 2026, on `feature/task-181/unstable-dependencies` (`8dad888`, !147). Tests and test helpers
(`*.test.*`, `src/test/`) are left out.

## Summary

| Design smell | Baseline | Now | Fixed | Justified |
|---|---|---|---|---|
| Duplicate abstraction | 27 | 0 | 27 | |
| Insufficient modularization | 7 | 0 | 7 | |
| Hub-like modularization | 2 | 2 | | 2 |
| Cyclic-dependent modularization | 0 | 0 | | |
| Unutilized abstraction | 0 | 0 | | |
| **Total** | **36** | **2** | **34** | **2** |

jscpd now finds 0 copied blocks in 180 files.

## Before refactoring: pinning behaviour

Before a shared part replaced its copies, tests pinned what the copies did, so the shared version
had to keep it. Each pin passed on the old code, then had to keep passing, unchanged, after the
refactor:

- `3b4764c`: what every http client sends and throws (before the shared fetch wrapper).
- `5543b65`: the admin form pages' shared behaviour (before the shared form parts and state).
- `f250761`: the admin sign-in page (before the shared sign-in form).

## What was fixed

### Duplicate abstraction (27)

Most copies were in the admin console, where each screen had been built from the one before it.

| Commit | Copies removed | What is shared now |
|---|---|---|
| `913fba0` | 8 | One fetch wrapper, `fetchJson` / `sendJson` in `src/api/request.js`, used by every `http*Api.js` client |
| `01bd56d` | 6 | Admin list stat cards, search box and filter drop-downs in `src/admin/ListParts.jsx` |
| `0727dbb` | 4 | One sign-in form for students and admins: `useSignInForm` and `SignInForm` in `src/auth` |
| `7dc123b` | 3 | `AdminTextField`, `SaveActions` and `SchoolChecks` in `src/admin/FormParts.jsx` |
| `fdc9b2a` | 3 | Form state and loading: `useAdminForm` and `loadInto` in `src/admin/useAdminForm.js` |
| `6c7e2a2` | 2 | `useInstantAction` (the on/off switch on a list row) and `LabelledInput` |
| `763a850` | 1 | `AdminListHeader`: page heading, count and stat cards |

The biggest one, the fetch wrapper: each http client had its own copy of "send the cookies, read
the JSON, turn a failed reply into an `ApiError`". Now there is one:

```js
// frontend/src/api/request.js
export async function fetchJson(url, init = {}, toError = defaultError) {
  const response = await fetch(url, { credentials: 'include', ...init });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw toError(response, data);
}
```

A client passes its own `toError` when it needs a special error (the auth client's `authError`
adds the `Retry-After` time of a 429), instead of copying the wrapper to change one line. A fix to how
replies are read is now made once for every client.

### Insufficient modularization (7)

Each file was split by responsibility into a sibling file, or the feature's folder, so each part
changes for one reason:

| File | Lines (counted) | Commit | What moved out |
|---|---|---|---|
| `admin-pages/AdminGuideFormPage.jsx` | 582 | `aa7c3aa` (#179) | The step editor to `AdminGuideStepEditor.jsx`; the answer, link and source fields to `AdminGuideFields.jsx` |
| `admin-pages/AdminTaskFormPage.jsx` | 515 | `bd8b793` (#180) | The form sections to `AdminTaskFormSections.jsx` |
| `admin-pages/AdminPlaceFormPage.jsx` | 404 | `adbe5ae` (#180) | The hours and holiday editors to `AdminPlaceEditors.jsx` |
| `api/mockChecklistApi.js` | 382 | `4e33faf` (#179) | Personal tasks (#21) to `mockPersonalTasksApi.js`; the per-student state both use to `mockChecklistState.js`. It re-exports the personal-task calls, so `checklistApi` is unchanged |
| `pages/EditAnswersPage.jsx` | 346 | `b716c5a` (#180) | Its parts to `src/profile` (`answerFields.jsx`, `useAnswerEditing.js`) |
| `api/mockAuthApi.js` | 343 | `d5bf6dd` (#179) | What the mock keeps in the browser (accounts, password hashing, link tokens, the session) to `mockAuthStore.js`; the file keeps only the endpoints |
| `pages/TaskPage.jsx` | 343 | `3caf240` (#180) | Its parts to `src/task` |

Splitting adds modules, so it was checked against the 30-module limit for a folder
([frontend-architecture-smells.md](frontend-architecture-smells.md)). `src/api` is at 30 after
the two mock splits.

## Why the rest is justified

### Hub-like modularization (2): `src/api/index.js` and `src/admin-api/index.js`

| Module | Used by | Uses |
|---|---|---|
| `src/api/index.js` | 30 modules | 19 |
| `src/admin-api/index.js` | 19 modules | 21 |

Each index is the switch between the in-browser mocks and the real backend (`VITE_USE_MOCK_API`,
CLAUDE.md 2a). It imports the mock and the real client for every feature and exports one of each:

```js
// frontend/src/api/index.js
export const USE_MOCK_API = import.meta.env.VITE_USE_MOCK_API !== 'false';
const useMock = USE_MOCK_API;

export const authApi = useMock ? mockAuthApi : httpAuthApi;
export const checklistApi = useMock ? mockChecklistApi : httpChecklistApi;
...
```

That is why it uses so many modules: two per feature. Every screen gets its clients here, which is
why so many modules use it. This is the point of the design (dependency inversion): screens depend
on the client contract, not on whether a mock or `fetch` answers it. Only this file knows which one
is used, and the Layer violation rule
([frontend-architecture-smells.md](frontend-architecture-smells.md)) makes sure no screen goes
around it. Taking it away would put the mock/real choice back in every screen.

#181 already split the switch in two: the admin clients moved to `src/admin-api/index.js`, so the
student and admin consoles depend only on their own clients. Each index is also only a list of
exports; it has no logic of its own to break.

**Alternative considered: split each index by feature.** For example `api/accountClients.js`
(auth, onboarding, address, notifications: 8 imports) and `api/checklistClients.js` (checklist,
guide, places, emergency, assistant: 9 imports), with `index.js` re-exporting both. Each file
would use fewer than 10 modules, so neither would be reported. We did not do it:

- The same 19 imports would only move one level down, and screens would still go through one
  index. Nothing becomes easier to change; it changes the shape to suit the threshold.
- `src/api` is at the 30-module limit, so two new files would first need others moved out.

## Re-running

```bash
npm run smells        # print the counts; the CSVs go to frontend/smells-out/
npm run smells:docs   # the same, but update docs/smells/frontend-*-smells.csv
```

`smells:docs` keeps each row's status and justification, but it only writes the smells it still
finds. Add the fixed rows back by hand after running it.

When adding a feature:

- Before copying a component or hook from another screen, look in `src/admin`
  (`ListParts.jsx`, `FormParts.jsx`, `useAdminForm.js`, `useAdminList.js`), `src/components` and
  `src/api/request.js`.
- Split a component inside its own file first; a new file counts toward its folder's 30.
- A new client is two more imports for the index, which is expected.
