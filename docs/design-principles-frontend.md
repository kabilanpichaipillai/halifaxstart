# Design principles: frontend (#198)

How the React frontend (`frontend/src`) follows SOLID, high cohesion and low coupling, the package
coupling principles (acyclic dependencies, stable dependencies, stable abstractions) and the four
object-oriented principles (abstraction, encapsulation, modularization, hierarchy), with the
metric values that back each claim and examples from the code. Measured on `develop` (4 Dec 2026,
after #179 and #181), over the 198 source modules; tests and test helpers (`*.test.*`, `src/test/`) are
left out, as in the smell reports. [Reproduce the numbers](#reproducing-the-numbers) at the end.

## Structure at a glance

The app is layered by folder. Each layer only imports layers below it, and
[dependency-cruiser](../frontend/.dependency-cruiser.cjs) checks the rules on every pipeline
(`frontend-smells`, see [Frontend code smells](../README.md#frontend-code-smells)).

```text
App.jsx (routes: the composition root)
  pages/, admin-pages/            screens: lay out sections, hold no business rules
  task/, profile/, ask/, admin/   feature parts and hooks shared by a few screens
  hooks/, auth/                   data loading; session and sign-in UI
  components/                     shared presentational parts (import only utils/)
  api/, admin-api/                clients; index.js picks mock or real backend
  checklist/, guides/             domain rules (pure functions); emergency/ the offline copy
  validation/, utils/, data/      form rules, helpers, static data (import nothing of ours but utils)
```

## Metrics

| Metric | Value | Threshold (smell rule) | Tool |
|---|---|---|---|
| Cyclomatic complexity per function | mean **1.95**, median 1, 90th percentile 4, max 8; 1 of 2,034 functions over 6 (`AdminTextField`, justified) | 6 | ESLint `complexity` |
| Function length (lines, no blanks/comments) | mean **8.5**, median 4, 90th percentile 21, max 99 | 100 | ESLint `max-lines-per-function` |
| Parameters per function | mean **1.3** over the 1,562 functions that take any (1.0 over all 2,034), max 4 | 4 | ESLint `max-params` |
| Module length | mean **81**, median 51, max 296 | 300 | ESLint `max-lines` |
| Duplicated code | **0.0 %** | 6+ lines / 70+ tokens | jscpd |
| Import cycles between modules | **0** | 0 | dependency-cruiser `no-circular` |
| Layer-rule violations | **0** (9 fixed in #181) | 0 | dependency-cruiser |
| Fan-out (our modules a module imports) | mean **3.0**, median 2 | | dependency-cruiser |
| Modules per folder | max **30** (`src/api`); `pages` 28, `admin-pages` 26, `components` 17 | 30 | dependency-cruiser (God component) |

**Folder coupling.** Ca = imports into the folder from outside it, Ce = imports out of it,
instability I = Ce / (Ca + Ce): 0 is depended on and depends on nothing, 1 is the opposite. Stable
folders sit at the bottom of the layering and the screens at the top, so dependencies point
towards stability (the Stable Dependencies Principle).

| Folder | Modules | Ca | Ce | I | Depends on |
|---|---|---|---|---|---|
| `utils` | 10 | 72 | 0 | 0.00 | nothing |
| `data`, `onboarding`, `guides` | 1 + 1 + 1 | 7 | 0 | 0.00 | nothing |
| `components` | 17 | 71 | 6 | 0.08 | `utils` |
| `admin` | 10 | 39 | 5 | 0.11 | `utils` |
| `validation` | 11 | 29 | 6 | 0.17 | `utils` |
| `ask` | 6 | 4 | 1 | 0.20 | `validation` |
| `api` | 30 | 94 | 24 | 0.20 | `utils`, `validation`, `data`, `onboarding` |
| `auth` | 8 | 20 | 10 | 0.33 | `api`, `components`, `validation`, `utils` |
| `checklist` | 4 | 13 | 8 | 0.38 | `utils` |
| `emergency` | 1 | 1 | 1 | 0.50 | `utils` |
| `hooks` | 7 | 8 | 13 | 0.62 | `api`, `emergency` |
| `task` | 10 | 11 | 18 | 0.62 | `components`, `api`, `checklist`, `validation`, `utils` |
| `admin-api` | 21 | 19 | 64 | 0.77 | `api`, `admin`, `validation`, `utils` |
| `profile` | 3 | 3 | 12 | 0.80 | `components`, `api`, `validation`, `utils` |
| `admin-pages` | 26 | 20 | 97 | 0.83 | screens' building blocks |
| `pages` | 28 | 21 | 121 | 0.85 | screens' building blocks |

Every folder dependency points to a more stable folder (lower I), with no exceptions: the scan
reports 0 architecture smells. The last two, `api` -> `checklist` and `admin` -> `validation`,
were fixed in #181 by moving the shared task-status, opening-hours and option-list rules into
`utils/` (`taskStatus.js`, `hours.js`, `choices.js`).

**Why there is no LCOM.** LCOM (Lack of Cohesion of Methods) measures how a class's methods share
its fields. The frontend has no classes apart from `ApiError`: it is function components, hooks
and modules of functions. Cohesion is shown instead by small modules and functions (table above),
feature folders under 30 modules, and 0 % duplication. LCOM for the backend comes from DPy (see
[Code smells (DPy)](../README.md#code-smells-dpy)).

## Single responsibility

Each module has one reason to change: screens lay out sections, hooks hold a screen's state and
calls, `validation/` holds form rules, `api/` talks to the backend.

The task page is 60 lines that only arrange its sections; #180 moved its status logic to a hook
and its parts to `src/task`
([TaskPage.jsx](../frontend/src/pages/TaskPage.jsx)):

```jsx
export default function TaskPage() {
  const { taskId } = useParams();
  const { status: loadStatus, task, retry, updateTask } = useTask(taskId);
  const guideStarted = useGuideStarted(task);
  const [today] = useState(todayInHalifax);
  const status = useTaskStatus(task, updateTask);
  const { tickError, toggleDocument } = useDocumentTicks(task, updateTask);

  if (loadStatus !== 'ready') return <TaskLoadState status={loadStatus} retry={retry} />;
  // ... header, "What to do", documents, links, office, feedback, report
```

Talking HTTP is one module's job. Every `http*Api.js` client used to carry its own copy of the
fetch code; #179 moved it to [request.js](../frontend/src/api/request.js), so cookies, JSON and
error mapping change in one place:

```js
export async function fetchJson(url, init = {}, toError = defaultError) {
  const response = await fetch(url, { credentials: 'include', ...init });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  throw toError(response, data);
}
```

Metric: function length mean 8.5 lines and module length mean 81 lines; jscpd finds 0 % duplicated
code (27 duplicate-abstraction smells fixed in #179).

## Open/closed

Behaviour is extended by adding a module or a table entry, not by editing the code that uses it.

- **New backend client:** write `httpXApi.js` / `mockXApi.js` and add one line to
  [api/index.js](../frontend/src/api/index.js). No screen changes.
- **Rule tables:** validation and the checklist rules are lists of small checks run in order, so a
  new rule is one more function. From [validation/place.js](../frontend/src/validation/place.js):

```js
function hoursError(hours) {
  const messages = DAYS.map(({ key, label }) => dayError(label, hours?.[key] ?? []));
  return messages.find(Boolean) ?? null;
}
```

Metric: cyclomatic complexity mean 1.95 and 90th percentile 4. #180 fixed 96 complex-method smells
this way instead of growing `if`/`else` chains.

## Liskov substitution

Every in-browser mock can stand in for the real client: each `mock*Api.js` has every call its
`http*Api.js` exports, with the same arguments, results and `ApiError` statuses, so the screens
behave the same with `VITE_USE_MOCK_API` on or off.

Metric: for all **18** client pairs that have a mock (8 student, 10 admin), **0** calls are missing
from the mock. The only exports that differ are contract constants (e.g. `CATEGORIES`), which
[admin-api/index.js](../frontend/src/admin-api/index.js) always takes from the `http` file.
[httpClients.test.js](../frontend/src/api/httpClients.test.js) pins each client's URL, method and
body against the backend contract.

The same call in both clients: one sends the request, the other applies the backend's rules in the
browser, and both resolve to `{ is_helpful, comment }` or throw an `ApiError` (422 for a bad
answer). From [httpChecklistApi.js](../frontend/src/api/httpChecklistApi.js):

```js
export function saveTaskFeedback(taskId, { is_helpful, comment = null }) {
  return request(`/api/v1/checklist/tasks/${taskId}/feedback`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_helpful, comment }),
  });
}
```

and from [mockChecklistApi.js](../frontend/src/api/mockChecklistApi.js):

```js
export async function saveTaskFeedback(taskId, { is_helpful, comment = null } = {}) {
  await simulateLatency();
  const email = signedInEmail();
  if (typeof is_helpful !== 'boolean') throw new ApiError(UNPROCESSABLE, 'Choose helpful or not helpful');
  const cleaned = cleanComment(comment);
  const problem = feedbackCommentProblem(cleaned);
  if (problem) throw new ApiError(UNPROCESSABLE, problem);
  await feedbackTask(taskId);
  // ... save the answer for this student and task, then
  return answer;
}
```

The mock's signature differs only by `= {}`: it also accepts a missing answer and rejects it with
the same 422 the backend gives. That is a weaker precondition than the real client's, which a
substitute may have; it never asks for more or returns something else.

## Interface segregation

Screens get small, feature-sized clients instead of one large API object: 9 student clients
(`authApi`, `checklistApi`, `placesApi`, ...) and 10 admin clients. A screen imports only the one
it needs. `TaskFeedback` uses 2 of `checklistApi`'s 13 calls and imports nothing else from the API
layer ([TaskFeedback.jsx](../frontend/src/task/TaskFeedback.jsx)):

```jsx
import { checklistApi } from '../api';
// ...
    checklistApi
      .getTaskFeedback(taskId)
// ...
      const result = await checklistApi.saveTaskFeedback(taskId, answer);
```

so a change to, say, the personal-task calls in the same client never touches it. Functions take few parameters (mean 1.3 where there are any, max 4).

Shared admin hooks are split the same way: `useAdminForm` (form state) and `loadInto` (loading)
in [admin/useAdminForm.js](../frontend/src/admin/useAdminForm.js), `useAdminList` for lists, so a
page takes only what it uses.

## Dependency inversion

Screens depend on an abstraction, the client exported by `api/index.js`, never on a concrete
`mock*` or `http*` module. Which one is used is decided once, at the edge:

```js
// The in-browser mocks are the default; set VITE_USE_MOCK_API=false to use the FastAPI backend.
export const USE_MOCK_API = import.meta.env.VITE_USE_MOCK_API !== 'false';
const useMock = USE_MOCK_API;

export const authApi = useMock ? mockAuthApi : httpAuthApi;
export const checklistApi = useMock ? mockChecklistApi : httpChecklistApi;
```

The rule is enforced, not just followed: dependency-cruiser's `api-through-index` and
`admin-api-through-index` rules report any screen importing a client file directly (9 such layer
violations were fixed in #181, 0 left), and `api-not-ui` stops the API layer importing screens.

The same idea keeps shared components free of the session. The app shell shows the "verify your
email" banner, which needs `src/auth`; instead of importing it, `AppLayout` takes it as a prop and
`App.jsx` passes it in (#181), so `src/components` depends only on `src/utils`
([AppLayout.jsx](../frontend/src/components/AppLayout.jsx), [App.jsx](../frontend/src/App.jsx)):

```jsx
export default function AppLayout({ variant, banner = null }) {
  // ... header and navigation
      {banner}
```

```jsx
// #181: the shell's verify banner, passed in so src/components doesn't import src/auth.
const VERIFY_BANNER = <VerifyEmailBanner />;
// ...
      <Route element={<AppLayout banner={VERIFY_BANNER} />}>
```

Before #181, `AppLayout` imported the banner itself, so `src/auth` and `src/components` imported
each other (a cycle).

## Cohesion and coupling

- **Cohesion:** code is grouped by feature (`ask/`, `task/`, `profile/`, `auth/`, `admin/`,
  `admin-pages/`, `admin-api/`, `guides/`), and no folder has more than 30 modules (God component
  smells fixed in #181 by moving admin code out of `pages/` and `components/`). `components/` holds
  only shared presentational parts; a part that needs the API, the session or the checklist rules
  lives in its feature folder (#181 moved 11 such modules out, so the folder went from 28 to 17).
- **Coupling:** 0 layer violations, 0 unstable dependencies, mean fan-out 3.0.
- **Acyclic Dependencies Principle:** the module and folder dependency graphs have no cycles
  (dependency-cruiser `no-circular`, 0 found). The last folder cycle, `auth` <-> `components`,
  was broken in #181 by passing the banner as a prop (see Dependency inversion).
- **Stable Dependencies Principle:** every folder depends only on folders with a lower instability
  I (table under Metrics), from `pages` (0.85) down to `utils` (0.00).
- **Shared rules, not copies:** the mocks reuse the same rule modules as the screens
  (`validation/*.js`, `utils/taskStatus.js`, `utils/hours.js`; 9 mock clients import one of
  them), so a rule exists once in the frontend and matches the backend's.

### Coupling types

From best to worst, as in the lecture's scale, and where each one appears:

| Type | In the frontend | Example |
|---|---|---|
| Data (best) | The usual case: API calls and hooks take the ids and values they use | `saveTaskFeedback(taskId, { is_helpful, comment })`; `usePlace(id)`; `useAdminList(load, failMessage)` |
| Stamp | Some task parts get the whole `task` from the API and read a few fields | `useGuideStarted(task)` reads `has_guide` and `id`; `LockedTaskDialog` reads `title` and `blocked_by`. Accepted, see below |
| Control | One flag that picks a layout | `AppLayout variant="focused"` (onboarding) hides the navigation. The caller names a layout; it does not need to know how the shell is built |
| External | Only through one module each | HTTP and cookies only in [api/request.js](../frontend/src/api/request.js); browser storage only through [utils/storage.js](../frontend/src/utils/storage.js), which also survives storage being blocked |
| Common | **One instance, in the mocks only;** apart from it, no two modules write the same global data | Every other browser-storage key (`hfx.*`) is read and written by exactly one module, and others go through its exported functions; the module-level variables `library` (`mockChecklistApi.js`) and `lastResendAt` (`mockAuthApi.js`) are private. The exception: `mockAuthStore.js` exports three keys (`TOKENS_KEY`, `RESET_TOKENS_KEY`, `FAILED_LOGINS_KEY`) that `mockAuthApi.js` writes directly while the store clears them in `clearAuthStore()`. See trade-offs |
| Content (worst) | **None** | Only exported names can be imported, and no module changes another's state or exported objects |

**Stamp coupling, why it stays:** the task object is the API's response for one task, and the task
page's parts all show part of it. Passing `task` keeps each call site one prop instead of three
to six, and the parts only read it. Where a part needs no task at all it gets plain values
(`TaskFeedback` takes `taskId`), so the stamp coupling stays inside `src/task` and the task page.

### Stable Abstractions Principle

The principle says the more stable a folder is (low I), the more abstract it should be
(abstractness A = abstract types / all types), so that it can be extended without being edited.
Distance from the main sequence is D = |A + I - 1|.

JavaScript has no interfaces or abstract classes, so A is close to 0 in every folder: the only
modules that are pure abstractions are the switches `api/index.js` and `admin-api/index.js`
(A = 1/30 = 0.03 for `api`, 1/21 = 0.05 for `admin-api`). Read literally, the stable folders sit
in the lecture's "zone of pain" (A = 0, I = 0.00 to 0.20: D = 0.77 for `api` up to 1.00 for
`utils`).

The zone of pain is painful because stable, concrete code has to be *edited*, and every change
ripples into its dependants. Our stable folders avoid that in two ways:

- **They are extended by adding modules, not editing them.** In the month to 4 Dec 2026, `src/utils`
  (I = 0.00) had 8 files added and 3 edited (all in the #180/#181 refactors), against 124 commits
  touching `src/pages` (I = 0.85). Most `src/components` changes in that month were #181 moving
  feature parts *out* of it (19 deletions), which is what made it stable and presentational.
- **What they export is a contract, not a mechanism.** `utils/` and `validation/` are pure
  functions with no state or I/O, so a caller depends only on inputs and outputs. In `api/`, the
  screens depend on the call signatures that both the mock and the real client implement (the
  "interface" of the Liskov section), pinned by
  [httpClients.test.js](../frontend/src/api/httpClients.test.js). That shared signature is the
  abstraction the principle asks for, even though JavaScript cannot declare it as a type.

## Object-oriented principles

The four principles from the lecture, applied to function components and modules instead of
classes:

| Principle | Enabling technique | Where |
|---|---|---|
| Abstraction | Crisp boundary, one responsibility, no duplication | Each client is one backend area (`checklistApi`, `placesApi`, ...); 0 % duplicated code |
| Encapsulation | Hide implementation details and variations | Hooks hide a screen's state, requests and races (`useTaskStatus` keeps a `latestChange` ref so only the newest status change shows its result); `request.js` hides fetch, cookies and error mapping; `api/index.js` hides whether a client is a mock or real |
| Modularization | Localize, decompose, acyclic, limit dependencies | Feature folders of at most 30 modules, functions of 8.5 lines on average, 0 cycles, mean fan-out 3.0 |
| Hierarchy | Meaningful classification and generalization; substitutability | The folder layers in "Structure at a glance" classify modules from screens down to helpers. The one class hierarchy, `ApiError extends Error`, is substitutable: code that catches any `Error` still gets a `message`, and API-aware code also reads `status` and `retryAfter`. Otherwise React favours composition over inheritance: screens are built from parts, not subclassed |

## Known trade-offs and open items

| Item | Why it is accepted, or what fixes it |
|---|---|
| `api/index.js` (fan-in 30, fan-out 19) and `admin-api/index.js` (19 / 21) are hub modules | They are the dependency-inversion switch above: every screen gets its client there. Justified in [frontend-design-smells.csv](smells/frontend-design-smells.csv) |
| `App.jsx` has fan-out 45 | It is the composition root: it maps every route to its screen and is the only module that does |
| Common coupling: `mockAuthApi.js` writes three `localStorage` keys owned by `mockAuthStore.js` | The two were one module until #179 split it to stay under the length limit. Mock-only (the real backend keeps tokens server-side), and both files change together. The fix is to move the token and failed-login reads and writes behind functions in `mockAuthStore.js`, as the session already is |
| Stamp coupling: task parts take the whole `task` | The parts only read it, and it is one API response; see Coupling types |
| Stable folders have abstractness near 0 (zone of pain on paper) | JavaScript has no interface types; the stable folders are pure functions extended by new modules, see Stable Abstractions Principle |
| `src/api` is at 30 modules, `pages` at 28 | At the God-component limit; new mock helpers or screens should split inside their own file or go in a feature folder |
| Some admin `http*` clients also export form constants (`CATEGORIES`, `PRIORITY_GROUPS`) | Minor mix of transport and form vocabulary; they could move to `src/admin` |

## Reproducing the numbers

From `frontend/`, after `npm ci`:

```bash
npm run smells   # dependency-cruiser folder metrics and cycles, jscpd duplication, smell counts
# Per-function complexity, length and parameters, and module length (everything reported, threshold 0):
npx eslint src --ignore-pattern '**/*.test.*' --ignore-pattern 'src/test/**' \
  --rule '{"complexity":["warn",0],"max-lines-per-function":["warn",{"max":0,"skipBlankLines":true,"skipComments":true}],"max-params":["warn",0],"max-lines":["warn",{"max":0,"skipBlankLines":true,"skipComments":true}]}' \
  -f json -o smells-out/functions.json
```

```bash
# Stable Abstractions evidence: files added (A), edited (M), deleted (D) per folder in a month
git log --since=2026-11-04 --until=2026-12-05 --name-status --format= -- src/utils | grep -v test | cut -f1 | sort | uniq -c
git log --since=2026-11-04 --until=2026-12-05 --format=%h -- src/pages | wc -l
# Common coupling check: every browser-storage key and the modules that name it
grep -rnoE "'hfx[.a-zA-Z_-]*'" src --include='*.js' --include='*.jsx' | grep -v test
```

`smells-out/depcruise.json` holds each folder's `afferentCouplings`, `efferentCouplings` and
`instability`; `smells-out/jscpd/jscpd-report.json` the duplication percentage.
