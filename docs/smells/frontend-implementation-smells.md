# Frontend implementation smells (#180)

What the frontend smell scan reports as implementation smells in `frontend/src`, what we fixed, and
why we keep the rest. The row-by-row list, with the fixing commit or a justification for every
instance, is [frontend-implementation-smells.csv](frontend-implementation-smells.csv).
Architecture and design smells are in [frontend-architecture-smells.md](frontend-architecture-smells.md)
and [frontend-design-smells.md](frontend-design-smells.md). The backend's report is
[implementation-smells.md](implementation-smells.md).

## How it was measured

ESLint 9 with [eslint-plugin-sonarjs](https://github.com/SonarSource/SonarJS) and the rules in
`frontend/eslint.smells.config.js`. `frontend/scripts/smell-report.js` gives each finding DPy's
smell name, and the thresholds follow the backend's where DPy has one:

| Implementation smell | Rule |
|---|---|
| Complex method | Cyclomatic complexity over 6 (as in the backend) |
| Long method | A function over 100 lines |
| Long parameter list | More than 4 parameters |
| Long statement | A line over 120 characters |
| Magic number | A number other than -1, 0, 1, 2 that isn't a named constant |
| Complex conditional | An expression with more than 3 `&&` / `\|\|` / `?:` |
| Deep nesting, Empty block, Missing default, Long identifier | `max-depth` 4, `no-empty`, `default-case`, names over 30 characters |

```bash
npm run smells        # from frontend/
```

The baseline was taken on `develop` on 30 Nov 2026 (#182). The numbers on this page are from
4 Dec 2026, on `feature/task-181/unstable-dependencies` (`8dad888`, !147). CI also shows these in
the merge request's Code Quality widget (`frontend-code-quality`). Tests and test helpers
(`*.test.*`, `src/test/`) are left out.

## Summary

| Implementation smell | Baseline | Now | Fixed | Justified |
|---|---|---|---|---|
| Magic number | 264 | 2 | 262 | 2 |
| Complex method | 97 | 1 | 96 | 1 |
| Long statement | 32 | 0 | 32 | |
| Long method | 28 | 0 | 28 | |
| Complex conditional | 4 | 0 | 4 | |
| Long parameter list | 1 | 0 | 1 | |
| Deep nesting, Empty block, Missing default, Long identifier | 0 | 0 | | |
| **Total** | **426** | **3** | **423** | **3** |

The largest function complexity left is 6, except the one justified below.

## Before refactoring: pinning behaviour

Most of this work rewrote functions without changing what they do. Where no test checked a
branch we were about to rewrite, a test was added first to pin it. They passed on the old code, so
they are not red steps; every refactor then had to keep them, and every other test, passing
unchanged:

| Commit | What it pins |
|---|---|
| `5c4db54` | Admin list filters, emergency contact order, the guide finish check |
| `df7af6d` | The admin Schools and Organisations lists |
| `a85952c` | Every admin mock's save rules |
| `5ea9581` | The mock auth API's answers |
| `36f40e0` | The mock checklist API's answers |
| `25300c9` | Which onboarding answers the mock accepts |
| `b32857c` | That the session actions keep their identity between renders |
| `8151612` | The combobox keys and the dialog's Tab trap |
| `4066fd4` | The failed Ask questions |
| `4ea370d` | Each page's branches (signed in or out, loading, errors, empty) before the page splits |

For the page splits (`9136539`, `600d4ed`) we also rendered the old and the new page side by side
in every state (16 admin and 14 student states) and compared the HTML. It was identical, and a
planted difference was caught each time, so the comparison was really checking.

## What was fixed

### Magic number (262)

Bare numbers got a name that says what they are, once, in the place that owns them:

| Commit | Change | Fixed |
|---|---|---|
| `2506a7a` (#180) | pass openReport one object, not 5 args | 3 |
| `0727dbb` (#179) | one sign-in form for students and admins | 14 |
| `69430fa` (#180) | name the HTTP status codes | 142 |
| `45c719a` (#180) | name the time units | 50 |
| `c5dacfc` (#180) | name the remaining magic numbers | 53 |
| | justified | 2 |

The status codes, as the backend uses `httpx.codes`:

```js
// frontend/src/api/statusCodes.js
export const NOT_FOUND = 404;
export const CONFLICT = 409;
export const UNPROCESSABLE = 422;
export const TOO_MANY_REQUESTS = 429;
```

The time units, so a duration reads as what it is (`INVITE_DAYS * DAY_MS`) instead of each file
multiplying `24 * 60 * 60 * 1000`:

```js
// frontend/src/utils/time.js
export const MINUTE_MS = SECONDS_PER_MINUTE * MS_PER_SECOND;
export const HOUR_MS = MINUTES_PER_HOUR * MINUTE_MS;
export const DAY_MS = HOURS_PER_DAY * HOUR_MS;
```

The rest (`c5dacfc`) were limits copied from the backend (named after the backend constant, e.g.
`REPORT_COMMENT_MAX_LENGTH`), sizes and counts named where they are used, and seed fields.

### Complex method (96)

Each function over complexity 6 was split into small named functions, usually in the same file.
Where a function was a chain of `if`s, each rule became one entry in a table checked in order,
so a new rule is a new entry rather than another branch.

| Commit | Change | Fixed |
|---|---|---|
| `b986fa7` (#180) | admin list filters as named checks | 2 |
| `913fba0` (#179) | one shared fetch wrapper for http clients | 1 |
| `0727dbb` (#179) | one sign-in form for students and admins | 4 |
| `7dc123b` (#179) | shared admin text field, save buttons, schools | 2 |
| `fdc9b2a` (#179) | shared admin form state and loading | 1 |
| `8fa0726` (#180) | split the admin Tasks list | 1 |
| `c96176c` (#180) | split the admin Emergency list | 2 |
| `0f0c765` (#180) | split the admin Schools and Organisations lists | 2 |
| `ff5022b` (#180) | split the admin Assistant monitor | 1 |
| `bd8b793` (#180) | split the admin task editor | 1 |
| `6d40d65` (#180) | split the admin organisation editor | 1 |
| `f5093e6` (#180) | split the admin emergency number editor | 1 |
| `adbe5ae` (#180) | split the admin place editor | 1 |
| `3caf240` (#180) | split the student task page | 1 |
| `b716c5a` (#180) | split Edit my answers | 2 |
| `88b2944` (#180) | split the profile address section | 2 |
| `560d12c` (#180) | split the sign-up page | 1 |
| `c24a05f` (#180) | split the personal task page | 1 |
| `64b15ae` (#180) | split the add / edit task dialog | 1 |
| `3aff53b` (#180) | split the reset password page | 2 |
| `58bbb64` (#180) | split the checklist body | 1 |
| `807f0ae` (#180) | one check per rule in the task mock | 2 |
| `134b1a6` (#180) | one check per rule in three admin mocks | 3 |
| `4f4da49` (#180) | smaller steps in the mock auth API | 5 |
| `37451b6` (#180) | smaller steps in the mock checklist API | 6 |
| `760dcfb` (#180) | smaller steps in four more API files | 4 |
| `6dfdb3e` (#180) | smaller steps in the validation helpers | 8 |
| `84b3d22` (#180) | smaller steps in the guide flow and task order | 3 |
| `96852f9` (#180) | smaller steps in the shared components | 12 |
| `ea8fa76` (#180) | smaller steps in the checklist and Ask hooks | 4 |
| `9136539` (#180) | smaller steps in the admin pages | 10 |
| `600d4ed` (#180) | smaller steps in the student pages | 8 |
| | justified | 1 |

### Long method (28)

Every function over 100 lines was a screen or a hook that did several jobs. Each was split into
the parts it renders (views, tables, load and end screens) and the hooks that hold its state.

| Commit | Change | Fixed |
|---|---|---|
| `01bd56d` (#179) | shared stat cards, search and filters | 1 |
| `0727dbb` (#179) | one sign-in form for students and admins | 1 |
| `7dc123b` (#179) | shared admin text field, save buttons, schools | 1 |
| `8fa0726` (#180) | split the admin Tasks list | 1 |
| `c96176c` (#180) | split the admin Emergency list | 1 |
| `0f0c765` (#180) | split the admin Schools and Organisations lists | 2 |
| `4bccee7` (#180) | split the admin Report queue | 1 |
| `ff5022b` (#180) | split the admin Assistant monitor | 1 |
| `bd8b793` (#180) | split the admin task editor | 1 |
| `6d40d65` (#180) | split the admin organisation editor | 1 |
| `2d3b199` (#180) | split the admin school editor | 1 |
| `f5093e6` (#180) | split the admin emergency number editor | 1 |
| `adbe5ae` (#180) | split the admin place editor | 1 |
| `d853016` (#180) | split the admin consulate editor | 1 |
| `3caf240` (#180) | split the student task page | 1 |
| `b716c5a` (#180) | split Edit my answers | 1 |
| `88b2944` (#180) | split the profile address section | 1 |
| `560d12c` (#180) | split the sign-up page | 1 |
| `153bd13` (#180) | split the SIN guide page | 1 |
| `c24a05f` (#180) | split the personal task page | 1 |
| `64b15ae` (#180) | split the add / edit task dialog | 1 |
| `3aff53b` (#180) | split the reset password page | 1 |
| `58bbb64` (#180) | split the checklist body | 1 |
| `2cfeb68` (#180) | split Report a problem | 1 |
| `d22a04c` (#180) | split Was this helpful? | 1 |
| `21563b1` (#180) | AuthProvider's session actions in one factory | 1 |
| `6a5f3fd` (#180) | split the mock Google chooser | 1 |

### Long statement (32)

| Commit | Change | Fixed |
|---|---|---|
| `7dc123b` (#179) | shared admin text field, save buttons, schools | 2 |
| `203f1fe` (#180) | one property per line in long objects | 14 |
| `8f33305` (#180) | split long SVG paths | 8 |
| `11a298f` (#180) | wrap the long text lines | 6 |
| `defdbd3` (#180) | split two long lines of place code | 2 |

Long objects now have one property per line, long strings and SVG paths are pieces joined with
`+`, so no line is over 120 characters. Nothing else changed.

### Complex conditional (4) and Long parameter list (1)

| Commit | Change | Fixed |
|---|---|---|
| `b986fa7` (#180) | admin list filters as named checks | 2 |
| `f40caef` (#180) | emergency contact order as a list of keys | 1 |
| `29d453a` (#180) | guide finish check in its own function | 1 |

The admin list pages filtered with one long condition. Each check is now a named function that
lets everything through while its filter is unset, so a page combines them with `&&`:

```js
// before, frontend/src/pages/AdminTasksPage.jsx
(!q ||
  t.title.toLowerCase().includes(q) ||
  t.slug.toLowerCase().includes(q) ||
  t.short_description.toLowerCase().includes(q)) &&
  (!category || t.category === category) && ...

// after, frontend/src/admin/filters.js
export function matchesText(search, ...fields) {
  return !search || fields.some((field) => field.toLowerCase().includes(search));
}
export function matchesChoice(picked, value) {
  return !picked || value === picked;
}
```

| Commit | Change | Fixed |
|---|---|---|
| `2506a7a` (#180) | pass openReport one object, not 5 args | 1 |

`openReport` in the mock report queue took five arguments. It now takes one object, so a call
names each value.

## Why the rest is justified

### Magic number (2): seed data in `src/admin-api/mockAssistantAdminApi.js`

Lines 30 and 31 set when two sample unanswered questions were last asked: `3 * DAY_MS` and
`5 * DAY_MS` ago. They are seed data for the in-browser mock, and `3 * DAY_MS` already reads as
"3 days ago". A constant such as `THREE_DAYS = 3` would only repeat the number.

### Complex method (1): `AdminTextField` in `src/admin/FormParts.jsx` (complexity 8)

It replaced two copies (`DetailField` and `TextField`), each of complexity 8, in `7dc123b`. So
fixing the duplication removed one instance. What is left are its branches: the optional hint and
the optional error, each tied to the input for screen readers (`aria-describedby`,
`aria-invalid`), and the input type. Splitting them would separate an input from the text that
describes it.

## Re-running

```bash
npm run smells        # print the counts; the CSVs go to frontend/smells-out/
npm run smells:docs   # the same, but update docs/smells/frontend-*-smells.csv
```

`smells:docs` keeps each row's status and justification (a row is matched by smell, file and
function, so it keeps its triage when its line moves), but it only writes the smells it still
finds. Add the fixed rows back by hand after running it.

`npm run lint` doesn't run these rules, so run `npm run smells` before committing, on your branch
and on `develop`, and compare. Name numbers in `src/api/statusCodes.js`, `src/utils/time.js` or
next to the code that owns them, and split a function before it passes complexity 6.
