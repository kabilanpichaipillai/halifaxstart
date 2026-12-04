# Design principles: frontend (#198)

How the React frontend (`frontend/src`) follows SOLID, high cohesion and low coupling, with the
metric values that back each claim and examples from the code. Measured on `develop` (3 Dec 2026,
after #179), over the 195 source modules; tests and test helpers (`*.test.*`, `src/test/`) are
left out, as in the smell reports. [Reproduce the numbers](#reproducing-the-numbers) at the end.

## Structure at a glance

The app is layered by folder. Each layer only imports layers below it, and
[dependency-cruiser](../frontend/.dependency-cruiser.cjs) checks the rules on every pipeline
(`frontend-smells`, see [Frontend code smells](../README.md#frontend-code-smells)).

```text
App.jsx (routes: the composition root)
  pages/, admin-pages/            screens: lay out sections, hold no business rules
  task/, profile/, ask/, admin/   feature parts and hooks shared by a few screens
  hooks/, auth/                   data loading, session
  components/                     shared presentational parts
  api/, admin-api/                clients; index.js picks mock or real backend
  checklist/, guides/, emergency/ domain rules (pure functions)
  validation/, utils/, data/      form rules, helpers, static data (import nothing of ours but utils)
```

## Metrics

| Metric | Value | Threshold (smell rule) | Tool |
|---|---|---|---|
| Cyclomatic complexity per function | mean **1.95**, median 1, 90th percentile 4, max 8; 1 of 2,034 functions over 6 (`AdminTextField`, justified) | 6 | ESLint `complexity` |
| Function length (lines, no blanks/comments) | mean **8.5**, median 4, 90th percentile 21, max 99 | 100 | ESLint `max-lines-per-function` |
| Parameters per function | mean **1.3**, max 4 | 4 | ESLint `max-params` |
| Module length | mean **83**, median 51, max 296 | 300 | ESLint `max-lines` |
| Duplicated code | **0.0 %** | 6+ lines / 70+ tokens | jscpd |
| Import cycles between modules | **0** | 0 | dependency-cruiser `no-circular` |
| Layer-rule violations | **0** (9 fixed in #181) | 0 | dependency-cruiser |
| Fan-out (our modules a module imports) | mean **3.0**, median 2 | | dependency-cruiser |
| Modules per folder | max **30** (`src/api`); `pages`, `components` 28 | 30 | dependency-cruiser (God component) |

**Folder coupling.** Ca = imports into the folder from outside it, Ce = imports out of it,
instability I = Ce / (Ca + Ce): 0 is depended on and depends on nothing, 1 is the opposite. Stable
folders sit at the bottom of the layering and the screens at the top, so dependencies point
towards stability (the Stable Dependencies Principle).

| Folder | Modules | Ca | Ce | I |
|---|---|---|---|---|
| `utils` | 5 | 60 | 0 | 0.00 |
| `onboarding`, `guides` | 1 + 1 | 5 | 0 | 0.00 |
| `admin` | 10 | 39 | 5 | 0.11 |
| `validation` | 11 | 31 | 4 | 0.11 |
| `emergency` | 4 | 6 | 1 | 0.14 |
| `ask` | 6 | 4 | 1 | 0.20 |
| `api` | 30 | 94 | 24 | 0.20 |
| `components` | 28 | 82 | 21 | 0.20 |
| `auth` | 4 | 18 | 6 | 0.25 |
| `checklist` | 4 | 16 | 6 | 0.27 |
| `hooks` | 9 | 10 | 17 | 0.63 |
| `admin-api` | 21 | 19 | 64 | 0.77 |
| `task` | 2 | 2 | 8 | 0.80 |
| `profile` | 2 | 2 | 9 | 0.82 |
| `admin-pages` | 26 | 20 | 97 | 0.83 |
| `pages` | 28 | 21 | 121 | 0.85 |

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

Metric: function length mean 8.5 lines and module length mean 83 lines; jscpd finds 0 % duplicated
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

## Interface segregation

Screens get small, feature-sized clients instead of one large API object: 9 student clients
(`authApi`, `checklistApi`, `placesApi`, ...) and 10 admin clients. A screen imports only the one
it needs. `TaskFeedback` uses 2 of `checklistApi`'s 13 calls and imports nothing else from the API
layer ([TaskFeedback.jsx](../frontend/src/components/TaskFeedback.jsx)):

```jsx
import { checklistApi } from '../api';
// ...
    checklistApi
      .getTaskFeedback(taskId)
// ...
      const result = await checklistApi.saveTaskFeedback(taskId, answer);
```

so a change to, say, the personal-task calls in the same client never touches it. Components take narrow props (mean 1.3 parameters per function, max 4).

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

## Cohesion and coupling

- **Cohesion:** code is grouped by feature (`ask/`, `task/`, `profile/`, `admin/`, `admin-pages/`,
  `admin-api/`, `guides/`, `emergency/`), and no folder has more than 30 modules (God component
  smells fixed in #181 by moving admin code out of `pages/` and `components/`).
- **Coupling:** 0 import cycles between modules, 0 layer violations, mean fan-out 3.0. Folder
  dependencies point towards stability (table above).
- **Shared rules, not copies:** the mocks reuse the same rule modules as the screens
  (`checklist/rules.js`, `guides/flow.js`, `validation/*.js`; 10 mock clients import one of
  them), so a rule exists once in the frontend and matches the backend's.

## Known trade-offs and open items

| Item | Why it is accepted, or what fixes it |
|---|---|
| `api/index.js` (fan-in 30, fan-out 19) and `admin-api/index.js` (19 / 21) are hub modules | They are the dependency-inversion switch above: every screen gets its client there. Justified in [frontend-design-smells.csv](smells/frontend-design-smells.csv) |
| `App.jsx` has fan-out 44 | It is the composition root: it maps every route to its screen and is the only module that does |
| `src/api` is at 30 modules, `pages`/`components` at 28 | At the God-component limit; new mock helpers or screens should split inside their own file or go in a feature folder |
| Unstable dependencies `api` -> `checklist` and `admin` -> `validation` | The mocks reuse the real rules instead of copying them. Justified in [frontend-architecture-smells.csv](smells/frontend-architecture-smells.csv) |
| `auth` and `components` import each other; `components` depends on `auth`, `hooks` and `checklist` | Fixed in #181 (open merge request): the sign-in UI moves to `src/auth` with the verify banner passed to `AppLayout` as a prop, and parts that use the API or checklist rules move to `src/task` and `src/profile`, so `components` imports only `src/utils` |
| Some admin `http*` clients also export form constants (`CATEGORIES`, `PRIORITY_GROUPS`) | Minor mix of transport and form vocabulary; they could move to `src/admin` |

## Reproducing the numbers

From `frontend/`, after `npm ci`:

```bash
npm run smells   # dependency-cruiser folder metrics and cycles, jscpd duplication, smell counts
# Per-function complexity, length and parameters (every function reported, threshold 0):
npx eslint src --ignore-pattern '**/*.test.*' --ignore-pattern 'src/test/**' \
  --rule '{"complexity":["warn",0],"max-lines-per-function":["warn",{"max":0,"skipBlankLines":true,"skipComments":true}],"max-params":["warn",0]}' \
  -f json -o smells-out/functions.json
```

`smells-out/depcruise.json` holds each folder's `afferentCouplings`, `efferentCouplings` and
`instability`; `smells-out/jscpd/jscpd-report.json` the duplication percentage.
