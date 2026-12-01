# HfxStart student web app

React 18 + Vite (JavaScript), mobile-first (works at 360 px wide).

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # Vitest + React Testing Library
npm run build
```

## Accounts (#5, #6)

- `/signup`: email, password, confirm password. Password needs 8+ characters with a letter and a
  number; confirm must match. Signing up also signs the student in.
- `/check-email`: says where the activation link went. The student cannot go further until the
  link is opened: **I've confirmed my email** (and coming back to the tab) re-checks the account and
  then goes to onboarding; **Resend email** is disabled for 60 s after each tap (survives a reload);
  **Log out and use a different account**. Google sign-up lands here too.
- `/login` (Sign in, wireframe page 5): email, password, **Remember me** (logged in for 30 days;
  otherwise the session ends with the browser). Any bad credentials show the same "Invalid email or
  password." After 10 failures in 15 minutes: "Too many attempts. Try again in 15 minutes." and
  **Sign in** is disabled for that email until the lockout ends.
- `/verify-email?token=…`: the link from the verification email (24 h, single use).
- Signed-in screens (`/checklist`, `/ask`, `/profile`, `/onboarding`) need an activated account:
  an unverified student is sent to `/check-email` (only `/emergency` stays open). They share a shell
  with the Emergency icon in the header, a "Please verify your email to start using HfxStart." banner
  with **Resend email** (seen on Emergency until the email is verified, wireframe F), and the bottom
  navigation. **Log out** is at the bottom of the Profile menu (wireframe G). Signed-out visitors are
  sent to `/login` and brought back afterwards.
- `/forgot-password` (#9, wireframe page 6): "Reset your password", an email field and **Send
  reset link**, with **Back to sign in** in the top bar. After sending, the form is replaced by
  "If an account uses that email, we've sent a link." whether or not the email has an account (no
  account enumeration). The mock logs the reset link to the console.
- `/reset-password?token=…` (#9, wireframe page 7): "Choose a new password" with **New password**
  and **Confirm new password**. The link works once and expires after 1 hour. It is checked first;
  an expired or used link shows "This link no longer works" with a link back to Forgot password
  instead of the form. **Save and sign in** uses the sign-up password rule, signs the student in
  (session ends with the browser) and opens the checklist.
- **Continue with Google** (#10) is on Sign up (above the form) and Sign in (below it). With the
  real API it goes to `/api/v1/auth/google/start`; the backend does the Google round trip, signs
  the student in with the same cookies as email log in (Sign in passes the Remember me choice) and
  lands a new account on onboarding and anyone else on the checklist. Problems come back as
  `?google_error=unverified|conflict|unavailable|failed` and show above the button;
  `?google_error=cancelled` is a normal exit and shows nothing. A Google account is verified
  straight away; an existing account with the same email is linked. The mock opens a stand-in
  "Choose an account" page at `/mock-google` (two sample accounts, "Use another account", Cancel,
  "Simulate a Google error") and only signs in once an account is picked.
- The Ask content is a placeholder for #57.

## Emergency (#63)

- `/emergency` (wireframe p. 36): "If someone is in immediate danger, call 911." then five sections
  (Emergency, Campus security, Mental health, Health, Non-emergency police). Every row is a `tel:`
  link. Reached from the header icon on every signed-in screen and from the Profile menu; it opens
  without signing in.
- Campus rows (security, counselling, health centre, walk-in clinic) follow the student's school.
  The mock guesses the school from the email domain (`@dal.ca`, `@smu.ca`, `@msvu.ca`, `@nscc.ca`;
  `existing@example.com` is Dalhousie) until onboarding (#13) saves it.
- Offline: the last copy is saved in localStorage and shown straight away, with "You're offline.
  These numbers were saved on [date]." 911, 811, the crisis line and police ship with the app, so
  they show even on a first visit with no connection. `public/sw.js` (registered in production
  builds only; try it with `npm run build && npm run preview`) keeps the app shell cached.
- Backend contract: `GET /api/v1/emergency` → `200 {school: {short_name, name} | null, contacts:
  [{id, section, name, description, phone, last_verified_at}]}` (see `src/api/httpEmergencyApi.js`).
- Mock numbers in `902-555-01xx` are placeholders (Q13); all numbers need verifying before release.
- **Consulate (#64):** the last section shows the consulate for the student's home country (office
  name, city, address, and Call / Email / Website rows). With no matching record it links to the
  Government of Canada's foreign representatives directory, so it is never empty; it is hidden for
  Canadian students. The API adds `home_country` and `consulate` to `GET /api/v1/emergency`, so the
  consulate is saved for offline use with the rest of the page. In the mock, `existing@example.com`
  is from India and new accounts have no home country (directory link) until onboarding (#13)
  saves one; all consulate details in `src/api/mockConsulates.js` are placeholders.
- **All consulates (#64):** below the student's own consulate, an "All consulates" box lists the 15
  home countries Group 6 named, each as a collapsed row. Tapping a row shows that office's details
  (one at a time); tapping it again hides them. A "Search countries" field finds any of the 122
  seeded countries (not only the 15) by country or city, ignoring case and accents. The API
  sends every record as `consulates` and the 15 as `featured_country_codes`, so the search works
  offline too. Those 15 get the office that serves Nova Scotia
  (e.g. the U.S. Consulate General in Halifax, India's Consulate General in Toronto; Iran has no
  mission in Canada, so Mexico takes its place). The backend seeds every country with an embassy
  or high commission in Canada (122, `backend/app/seed/data/consulates.json`; the others get
  their mission in Ottawa), so a student from any of them still sees their own consulate in the
  Consulate section. The API sends the box's list as `consulates` in `GET /api/v1/emergency`, so
  it works offline too. The mock copies the seed for 12 of the 15; India, China and Nigeria keep
  their placeholders.
- **Up to date (#64, A4):** the page asks the API again whenever the student comes back to it
  (switching back to the tab or app), so an admin's change shows without a reload. Only the newest
  answer is used, and the API sends `Cache-Control: no-store`, so the browser never reuses an old
  copy. The offline copy above is unchanged.

## Admin: Consulates (#64, A4)

Sign in at `/admin/login` (mock: `admin@dal.ca` / `Admin-demo-pass1!`) and choose **Consulates**.

1. **List** (`/admin/consulates`): every consulate by country, with office, city, phone, when it
   was last verified ("Never" until an admin checks it) and whether students see it. Search by
   country, city or office (accents ignored), show all / shown to students / turned off, and sort
   by country or by last verified (never checked first). The 15 starting countries are there
   from the seed (AC3).
2. **Add** (`/admin/consulates/new`, AC1): pick the country from the list (not Canada, and only
   once per country: a second one is refused), then office name, city, address, phone, optional
   email and an `https://` website. It is saved as verified now.
3. **Edit** (`/admin/consulates/<country code>`, AC2): the country can't change. **Save** keeps
   the last verified date; **Save & mark verified** sets it to now. **Turn off** hides it from
   students, who then get the Government of Canada directory link; **Turn on** brings it back.
   Unsaved edits in the form are kept when turning it off or on.
4. **Emergency page (AC4):** a student sees the change the next time their page loads or when
   they come back to it. In the mock, sign out and sign in as `existing@example.com` (from India)
   to see it.

The backend keeps an admin's work when the API reseeds on start: a consulate an admin has saved
is never overwritten by `consulates.json`. Contract: `src/admin-api/httpConsulatesAdminApi.js`.

## Onboarding (#13)

Five questions, one per screen at `/onboarding/<step>` (wireframes pp. 10–15), with "Question N of
5" and a progress bar:

| Step | Question | Answer |
|---|---|---|
| `school` | Which school are you starting at? | Radio cards; list from `getSchools()` (seeded DAL, SMU, MSVU, NSCC, Other) |
| `program` | What will you study? | Optional text; **Skip** moves on and clears it |
| `arrival` | When do you arrive in Halifax? | Type DD/MM/YYYY or pick from the calendar; within 12 months either side of today (Halifax time) |
| `country` | What is your home country? | Type-ahead; must pick from the list (ISO 3166-1 alpha-2, `src/data/countries.json`) |
| `international` | Are you an international student? | Yes / No; last button is **See my checklist** |

Onboarding is laid out as a web page: the header (with the Emergency icon) spans the full width,
the questions sit in a centred ~460px column, and there is no bottom navigation (phones get the same,
narrower). Next stays disabled until the question is answered; Back is disabled on question 1. Each answer is
saved when Next is clicked, so `/onboarding` resumes on the next unanswered question with earlier
answers kept; answers not saved yet survive Back/Next. Later questions can't be opened by URL before
earlier ones are answered. After finishing, Profile → **Edit my answers** → **Redo onboarding**
reopens question 1 with the answers filled in.

With `VITE_USE_MOCK_API=false`, `src/api/httpOnboardingApi.js` calls the backend (#129):
`GET /api/v1/schools`, `GET`/`PATCH /api/v1/onboarding` and `POST /api/v1/onboarding/complete`. It
maps the API's `null` answers to the empty values the screens use, and in dev mode it logs each
request and response to the console (`console.debug`, shown at the Verbose level). In mock mode,
`src/api/mockOnboardingApi.js` keeps the answers per student in localStorage, so resuming works in
the same browser only. Both follow this contract:

| Call | Returns |
|---|---|
| `getSchools()` | `[{id, short_name, name}]` |
| `getOnboarding()` | `{answers: {school_id, program, arrival_date, home_country, is_international}, current_step, completed}` |
| `saveOnboardingAnswers(answers, currentStep)` | updated state; `422` for an unknown school/country or bad date; `program: null` clears it |
| `completeOnboarding()` | `{…, completed: true}`; `422` if a required answer is missing |

Not done yet: sending a new student to onboarding straight after their first log in, and keeping
`/onboarding` reachable only from Profile once finished.

## Profile address (#15)

Profile has an optional **Address** section (`src/components/ProfileAddress.jsx`). With no
address it says "I don't have an address yet", with the helper "Used to find the nearest office
and directions. Never shown to anyone else." The field is a combobox: from the 3rd character (after
a 250 ms pause in typing) it asks for up to five suggestions near Halifax. Pick one with the mouse,
or with the arrow keys and Enter, or keep what you typed, then press **Save address**. The saved
address shows as a card with **Clear**. The length (3–255 characters after trimming) and SIN
checks run before anything is sent (`src/validation/address.js`), and a SIN is never sent to the
search either. The visit pack then starts directions from the address and says "Directions start
from your saved address." without printing the address.

- Contract (`src/api/httpAddressApi.js`): `GET /api/v1/profile/address` → `200 {address}` (null
  when none); `PUT` `{address}` → `200 {address}` trimmed, `422` for under 3 or over 255
  characters or a SIN, `409` before onboarding has started; `DELETE` → `200 {address: null}`;
  `GET /api/v1/profile/address/suggestions?q=` → `200 {suggestions: [string]}` (empty when the
  search is down), `422` for under 3 or over 100 characters or a SIN. All: `401` signed out, `403`
  unverified.
- The mock (`src/api/mockAddressApi.js`) keeps the address per student in this browser and
  suggests from a few Halifax addresses.

## Edit my answers (#14)

Profile → **Edit my answers** opens `/profile/answers` (wireframe p. 16): display name, email
(read only), school, program, arrival date, home country and international student, one row each.
Edit (Add while empty) turns the value into an inline field with Save and Cancel; Escape cancels.
The page reads `getOnboarding()` and `getSchools()` and saves each field on its own with
`saveOnboardingAnswers({field: value}, current_step)`, keeping the saved `current_step` so onboarding
resumes where it was. It checks the same rules as onboarding (school required, arrival within a year
either side of today, country from the list) and shows the server's 422 message if a save is refused.
The display name stays on the page for now: `users.display_name` has no endpoint yet. Redo
onboarding, Log out, Notification settings and Emergency numbers sit under the rows.

## Checklist (#17)

`/checklist` (wireframe p. 21) is the first screen after log in and after onboarding.

- Header: "Hi there" (or the display name once Profile sets one), "X of Y done" with a progress
  bar, a **Hide completed** switch (remembered in this browser) and **Add a task**.
- Four groups in this order, each opening and closing, with a count: **Do now · Do soon · Explore ·
  Later**. All four start open. An empty group shows a friendly line.
- Each row: tick box (mark done), title, due date or "No deadline", status, a lock with "Finish …
  first" when a prerequisite isn't Done or Applied (#20), and the estimated time. Personal tasks get
  a "Personal" tag and count toward progress.
- Rules (`src/checklist/rules.js`): an unfinished task due within **7 days** or overdue moves into
  Do now, whatever its usual group. Overdue rows show a red **Overdue** chip and "Was due 31 Aug".
  Due within 3 days is orange ("Due in 2 days · 5 Sep"). Done tasks drop to the bottom of their
  group, struck through.
- Ticking a row updates the bar at once, saves, then reloads the list so unlocks show. Unticking
  puts back the previous status. Ticking a locked task is allowed, with a warning.
- Next-step toast (#61, `src/components/NextStepToast.jsx`): when a tick unlocks tasks (the
  `unlocked` list in the status response), a white card with a teal check floats above the bottom
  bar: "You finished Get a SIN", "You can now start:" and one row per unlocked task (a › link to
  `/tasks/<id>`). It stays until
  **Dismiss**, a later tick that unlocks more replaces it, and an untick removes it. The backend
  sends the same list as one email when the Next-step notifications switch is on; the toast shows
  either way.
- Tapping a locked, unfinished task asks first (#20, p. 24): "Open a bank account is locked",
  "Finish this task first:" with a list of the prerequisites, each a link to its task, and "It
  unlocks once it is Done or Applied. You can still open it now and change its status." **Open anyway**
  opens the task; **Cancel** or Escape stays on the checklist with focus back on the row. Once the
  last prerequisite is Done or Applied the task opens straight away; unticking it asks again.
  Ctrl/Cmd-click still opens a new tab. Prerequisites the student can't see never lock a task.
- A student who hasn't finished onboarding gets "Start the questions" instead of the list.
- Tapping a row opens its task page: `/tasks/<id>` (#18) or `/tasks/personal/<id>` (#21).
- The mock (`src/api/mockChecklistApi.js`) builds the list from the onboarding answers and the
  placeholder library in `src/api/mockTaskLibrary.js` (15 tasks; content unverified, Q13).
- Backend contract (see `src/api/httpChecklistApi.js`): `GET /api/v1/checklist` → `200
  {display_name, tasks: [{id, title, short_description, category, priority_group,
  estimated_time_minutes, is_personal, due_date, status, locked, blocked_by: [{id, title}],
  effective_group, deadline_state}], progress: {done, total}}`, `409` until onboarding is finished.
  `effective_group` and `deadline_state` (`none | ok | warning | overdue`) are the same rules as
  `src/checklist/rules.js`, worked out by the server for today in Halifax (#168). The page still
  regroups locally after a status change so the bar moves without a reload. `PATCH /api/v1/checklist/tasks/{id}` and
  `/api/v1/checklist/personal-tasks/{id}` `{status}` → `200 {id, status, unlocked: [{id, title}]}`.

## Add a task (#21)

**Add a task** on the checklist opens a form on top of the page (wireframe p. 22): "Only you can see
tasks you add.", **Title** (required, up to 255 characters), **Due date (optional)** (DD/MM/YYYY or
the onboarding calendar; any real date) and **Notes (optional)** (up to 1000 characters), then
**Cancel** / **Add task**.

- The new task shows at once with a "Personal" tag and status Not started, the progress total goes
  up, and "Added "…" to your checklist." is announced.
- Personal tasks land in **Do soon** (the #21 story). Like any task, they move up to Do now when
  due within 7 days. Wireframe p. 22 had Do soon only within 30 days, otherwise Later.
- A missing title or a date that isn't real is explained under the field, and focus moves there.
  If saving fails, the form stays open with what was typed.
- Keyboard: focus starts in Title and stays inside the form, Escape closes the calendar first and
  then the form, and closing returns focus to **Add a task**.
- Private: personal tasks are kept per student (the mock stores them per email in this browser).
- Not yet: the pencil icon, and editing and deleting a personal task.
- Backend contract: `POST /api/v1/checklist/personal-tasks` `{title, due_date: "YYYY-MM-DD" |
  null, notes}` → `201` the new task shaped like a checklist item, `422` for an empty or too-long
  title, a bad date or too-long notes.

## Personal task page (#21)

Tapping a personal task on the checklist opens `/tasks/personal/<id>` (wireframe p. 26). It's a
simpler page than a library task:

- **‹ Back to checklist**, the title with a "Personal" tag, the due date (or "No deadline") with
  "Only you can see this task.", the **status selector**, and the **Notes** (or "No notes."). Line
  breaks in the notes are kept.
- **Status selector**: Not started · In progress · Done (the same buttons as the task page, without
  Applied). A change shows at once, saves, and says "Status saved: …"; the checklist and its
  progress bar show it, and it survives logging out. If saving fails, the old status comes back
  with a message. No Mark done (not on p. 26).
- Due dates use the checklist colours and words: red "Was due …" with an **Overdue** chip, orange
  "Due in 2 days · …".
- No Applied, office, source or feedback (wireframe p. 26).
- A task that doesn't exist, someone else's task, and a link that isn't a task number all show the
  same "We can't find this task", so it never hints that another student's task exists.
- **Edit** reopens the Add a task form as "Edit task", filled in with the title, date and notes,
  checked the same way, with **Save changes**. Saving updates the page ("Changes saved.") and the
  checklist; the status stays. Cancel or Escape closes it without saving. If saving fails, the
  form stays open with what was typed.
- **Delete** asks once: "Delete this task?" with Cancel (focused first) and Delete. Deleting goes
  back to the checklist, which says "Deleted "…"."; an old link to it then shows "We can't find
  this task". If deleting fails, the question stays open with a message.
- Backend contract: `GET /api/v1/checklist/personal-tasks/{id}` → `200 {id, title, due_date,
  notes, status}`, `404` when it doesn't exist or isn't the student's. The status is saved with
  `PATCH /api/v1/checklist/personal-tasks/{id}` `{status}` (already in the contract; `applied` →
  `422`). Edit is `PUT` on the same path with `{title, due_date, notes}` → `200` the task (status
  unchanged), `422` as for adding; Delete is `DELETE` on it → `204`. Both `404` like the GET.

## Task page (#18)

Tapping a library task on the checklist opens `/tasks/<id>` (wireframe p. 23; layout from the
PRD, Q14):

- **‹ Back to checklist**, the title and short description, the deadline in words and colour
  (red **Overdue** chip + "Was due …", orange within 3 days), "About 30 min", the group it's in on
  the checklist (so a task due within 7 days says Do now).
- **Status selector** (#21): Not started · In progress · Applied · Done as one row of buttons
  (radio buttons underneath, so arrow keys and screen readers work). **Applied** only appears on
  tasks that are applications (`is_application`); the mock refuses it elsewhere with a `422`,
  personal tasks included. A change shows at once, saves, and says "Status saved: …"; the checklist
  shows it and it survives logging out. On a locked task it saves with "Saved. You haven't finished
  … yet." If saving fails, the old status comes back with a message.
- **Mark done** sits beside the selector (hidden once the task is Done). It saves Done and shows a
  short message with **Undo**: "Marked as done." plus "Unlocked: …" when that freed other tasks
  (from the `unlocked` list in the status response; each title links to its task, #61). Keyboard
  focus moves to Undo. **Undo** saves
  the status it had before (Not started, In progress or Applied) and says "Undone. Status is back
  to …", plus "Locked again: …" for the tasks it had unlocked. Locks come from the statuses, so the
  checklist shows them locked again too. Picking Done in the selector has no Undo (picking the old
  status is the undo there).
- **What to do**, **Bring these documents** (left out when there are none), **Official links**
  (open in a new tab), then "Source: … · Last checked …" on every task.
- Each document has a **tick box** (tap the box or the name). A tick shows at once and is saved
  for that student, so it is still there after leaving the page or logging out; other students
  don't see it. Ticking doesn't change the task's status. If saving fails, the box goes back and
  says "We couldn't save that tick. Please try again." The visit pack (#55) shows the same ticks.
- **Where to go**, only when the task is linked to a Place (Q10): office, address, phone (tap to
  call), today's hours in Halifax time ("Closed today (Remembrance Day)" on a holiday) and the
  next three holiday closures. Beside the main column on screens 900 px and wider.
- **Was this helpful?** (#59, `src/components/TaskFeedback.jsx`): thumbs up/down at the bottom of library tasks
  only, comment of up to 500 characters after choosing. The backend is built
  (`GET`/`PUT /api/v1/checklist/tasks/{id}/feedback`, contract in `src/api/httpChecklistApi.js`).
  **Yes** / **No** save straight away and say "Thanks — we review feedback every week."; the
  comment box (with a 0/500 count) and **Send comment** appear once one is chosen. The earlier
  choice and comment are shown on return; choosing the other thumb replaces the answer and keeps
  the saved comment. A comment holding a SIN is refused on the page and never sent. If saving
  fails, the thumb goes back with "We couldn't save that. Please try again." It is the last
  section, after the office, and full width on wide screens.
- **Prepare my visit** (#55, `src/pages/VisitPackPage.jsx`): a button under Where to go, only
  when the task has an office. It opens `/tasks/<id>/visit`, one printable page: **What to bring**
  (the task's documents, ticked or not; the same ticks as the task page, saved the same way),
  **Where to go** (office, address, tap-to-dial phone, typical wait when known, and **Get
  directions**, which opens the maps app by bus, from the student's saved address (#15) with
  "Directions start from your saved address.", else from their campus with "Directions start
  from Dalhousie University, Halifax.", or from where they are for school Other), **Opening hours**
  today and tomorrow in Halifax time ("Closed (Christmas Day)" on a holiday), the **Official
  page** link and **Print or save as PDF** (the browser's print dialog; printing hides the header,
  the buttons and the back link, and writes the official link out). A task with no office says
  "No visit to prepare". Contract `GET /api/v1/checklist/tasks/{id}/visit-pack` in
  `src/api/httpChecklistApi.js`; the hours and directions helpers are in `src/checklist/visit.js`.
- A locked task starts with a dark banner, "You need to finish this first:", linking to each
  unfinished prerequisite (#20, p. 24).
- A task that doesn't apply to the student (another school or student type), a link that isn't a
  task number, or no finished onboarding: "This task isn't on your checklist", no details, and
  **Check my profile** (#19, p. 25). It doesn't say the reason yet.
- Mock content is in `MOCK_TASK_DETAILS` (`src/api/mockTaskLibrary.js`) and `src/api/mockPlaces.js`:
  placeholders (example.org links, 555 numbers) until verified (Q13).
- **Start guided application** shows only when the task has a guide (`has_guide`; in the mock,
  only SIN), under Where to go. It opens the guide at `/tasks/<id>/guide` (see SIN guide below).
- Not yet: the "Start this before your SIN?" dialog on page 24 (a saved-with-warning message for
  now).
- Backend contract (see `src/api/httpChecklistApi.js`): `GET /api/v1/checklist/tasks/{id}` → `200`
  the checklist item plus `{full_description, required_documents, ticked_documents,
  official_links: [{label, url}], source_url, last_verified_at, is_application, has_guide, place}`,
  `404` when it doesn't exist or doesn't apply.
  `PATCH /api/v1/checklist/tasks/{id}/documents` `{document, ticked}` → `200 {id, ticked_documents}`
  (stored in `user_document_ticks`), `404` as above, `422` when the document isn't on the task.

## Report a problem and the report queue (#48)

- Student (#111, `src/components/ReportProblem.jsx`): a **Report a problem** link, the very last
  thing on library task pages, under Was this helpful? (never on personal tasks). It opens a form:
  **What's wrong?** with Wrong information, Scam, Spam, Harassment and Other (none chosen), and a
  comment of up to 1000 characters with a count, **(required)** for Other and optional otherwise.
  **Send report** with no reason says "Choose a reason."; Other with a blank comment says "Tell
  us what's wrong when the reason is Other."; a comment holding a SIN is refused on the page and
  never sent. Sent, the form closes and the page says "Thanks, we'll look into it." Reporting the
  same task again updates the student's open report rather than adding one. If sending fails, the
  form stays with "We couldn't send that. Please try again." **Cancel** closes it unsent. Rules are
  in `src/validation/problemReport.js`, used by the page and the mock. Contract in
  `src/api/httpChecklistApi.js` (`POST /api/v1/checklist/tasks/{id}/report`).
- Admin, A5 (#112, `src/admin-pages/AdminReportsPage.jsx`): **Reports** in the admin menu opens
  `/admin/reports`, the **Report queue**, with **Open**, **Resolved** and **Dismissed** tabs (Open
  first). Each row shows the reported task with **Open in editor**, the reason, the comment and the
  age ("Today", "2 days ago"); never the student who reported it. Open rows have **Resolve**,
  **Dismiss** and **Hide item**: the row leaves Open at once ("Report resolved.", "Report
  dismissed.", "Item hidden: students no longer see this task.") and shows in its tab with the
  outcome (Resolved, Dismissed or Hidden), the admin's email and the date. If another admin
  handled it first (409) the page says "Someone already handled this report." and reloads the tab.
  Hide turns the task off for students (backend); the mock (`src/admin-api/mockReportsAdminApi.js`, three
  seeded reports) only files the report. Contract in `src/admin-api/httpReportsAdminApi.js`.
- Admin, A5 (#112): `GET /api/v1/admin/reports?status=open|resolved|dismissed` (default `open`)
  → `200 [{id, task: {id, title}, reason, comment, status, created_at, updated_at, action_taken,
  handled_by_email, resolved_at}]`, newest first. It never names the reporter.
  `PATCH /api/v1/admin/reports/{id}` `{action: resolve | dismiss | hide}` → `200` the row with who
  (`handled_by_email`) and when (`resolved_at`). Hide deactivates the task, so students no longer
  see it, and files the report under Resolved with `action_taken: "hidden"`. `409` when the report
  was already handled, `404` unknown, `422` unknown action or tab, `403` for non-admins.

## Ask (#57)

- `/ask` (the **Ask** tab) is a plain chat: the student's questions on the right, answers on the left,
  newest at the bottom. An empty conversation shows four starter questions; tapping one sends it.
- Each answer has **source chips** naming the tasks and places it came from (never outside links).
  A task chip opens `/tasks/<id>`, a place chip opens `/places/<id>` (office, address, phone, hours
  today, closures, **Get directions** in the maps app).
- The box (500 characters, Enter sends, Shift+Enter adds a line) and **Send** are pinned to the
  bottom and disabled while an answer loads ("Finding an answer…"). A failed answer shows
  "Something went wrong" with **Retry**, which resends the same question. At the daily limit (429)
  it says "You’ve reached today’s limit — try the checklist or come back tomorrow.", with a link
  to the checklist and no Retry (#52).
- **New conversation** clears the screen; the server keeps the conversation, so the latest one
  reopens next time. On a phone the bottom bar hides while the box has focus, so the chat keeps the
  room the keyboard leaves.
- #170: with `VITE_USE_MOCK_API=false` the **backend keeps the conversation** in the database, so it
  reopens on any device after signing in. Answers cite only tasks on the student's checklist and
  active places.
- #47: where backend answers come from is set by `LLM_PROVIDER`
  (`backend/app/services/answerers.py`):
  - `keyword` (default): three starter questions get fixed answers; any other question quotes
    the best-matching checklist task and cites the close matches. No match gives the "I don't have
    verified information" fallback.
  - `openrouter`: three starter questions keep their fixed answers; for any other question a
    free [OpenRouter](https://openrouter.ai) model (`ASSISTANT_MODEL`, an id ending in `:free`)
    writes a short answer from only the matching checklist items. Ids it
    invents are dropped, links are removed, and immigration, tax or legal advice gets a fixed
    redirect. If the model is slower than 5 s (`ASSISTANT_TIMEOUT_SECONDS`), the keyword answer
    is given instead, so an answer arrives in about 6 s (#190). If it is rate limited, down or
    replies with something unusable, the API answers `503` ("try again in a moment"), nothing is
    saved, and the page shows Retry. Only the question and the matching checklist text are sent, never profile
    answers or personal tasks. Without `OPENROUTER_API_KEY` and `ASSISTANT_MODEL` the keyword
    answerer is used.
  - `canned`: only the fixed starter answers.
- #188, with every provider: a question asking for immigration, tax or legal advice gets a fixed
  redirect (international office, IRCC, CRA) with no sources; links and email addresses are
  removed from every answer; keyword answers quote at most two sentences of the matching task.
- A question holding a SIN (nine digits, e.g. `123 456 789`) is refused with a short message, no
  Retry, and the question isn't shown or saved. A phone number is not mistaken for one.
- #189: with no verified answer the backend says "I don't have verified information on that." and
  who can help: the student's international student office (name, phone and a place chip when
  known, else the task chip and school name) or, for a domestic student, student services at
  their school. The question is logged for admins.
- #191: "Do I need a bus pass?" has no fixed answer, because it depends on the school: it is
  answered from the student's own tasks (Dal: the U-Pass included in fees; SMU, MSVU, NSCC: the
  student bus pass). Retrieval only searches the student's own checklist, so a domestic student
  never gets international-only content, and a question matching nothing finds nothing.
- The mock (`src/api/mockAssistantApi.js`) keeps the conversation in this browser and gives the same
  starter answers (the bus pass one by school) and the advice redirect; anything else gets the general fallback ("Your school's
  international student office can help."). Like the
  backend it allows 30 questions per student per Halifax day (refused questions don't count, New
  conversation doesn't reset it), then answers `429`.
- Place chips: `placesApi` follows the mock flag (#55 added the backend's places endpoint). The
  backend only cites places that exist in the database, and the seed has none yet (Q13), so with
  the backend answers have task chips only.
- Backend contract (see `src/api/httpAssistantApi.js`): `GET /api/v1/assistant/conversation` →
  `200 {id, messages}` (`id: null` before the first question);
  `POST /api/v1/assistant/conversation/messages` `{question}` → `201 {question, answer}`, `422`
  empty, too long or holding a SIN, `429` + `Retry-After` (seconds to Halifax midnight) after 30
  questions that day (#52; only saved questions count, not 422s or 503s),
  `503` when the model can't answer right now (Retry);
  `POST /api/v1/assistant/conversations` → `201 {id, messages: []}` (the old one is kept). A message
  is `{id, role: student | assistant, text, created_at, sources: [{type: task | place, id, label}]}`.
- Trying the model locally: put your own `OPENROUTER_API_KEY` and a free `ASSISTANT_MODEL` in the
  root `.env` (root `README.md` has the steps), then `docker compose up --build`.
  Place page (see `src/api/httpPlacesApi.js`): `GET /api/v1/places/{id}` → `200` the Place with its
  `id`, website and typical wait, `404` when it doesn't exist or is inactive. Visit pack (#55):
  `GET /api/v1/checklist/tasks/{id}/visit-pack`, contract in `src/api/httpChecklistApi.js`; the
  backend is built, the page isn't yet.

## Notifications (#185, part of #62)

Profile → **Notifications** (`/settings/notifications`) has three switches: Deadline reminders,
Next-step notifications and Weekly summary, each with a one-line hint. They start on. A switch
saves as soon as it changes and "Saved" appears under the list; if the save fails the switch goes
back and an error says so, so the page never shows a setting that wasn't saved.

- Contract (`src/api/httpNotificationsApi.js`): `GET /api/v1/notifications/settings` → `200`
  `{deadline_reminders, next_step_emails, weekly_summary}`; `PATCH` the same path with only the
  switch that changed (e.g. `{"weekly_summary": false}`) → `200` all three as saved, `422` for
  `null`, a non-boolean or an unknown field. Both are `401` signed out and `403` until the email
  is verified.
- The mock keeps each student's switches in `localStorage`.
- **Unsubscribe page (#186).** `/unsubscribe?token=...&type=<switch name>` is the footer link in
  every email. It works signed in or out: it calls `POST /api/v1/notifications/unsubscribe` with
  the same query (no cookies) and shows "You're unsubscribed", naming the email type, with a
  **Manage all notifications** link. A 404/422, or a link with a part missing, shows "This link
  doesn't work" (with the same link); a network error shows Try again. In mock mode there are no
  emails, so `unsubscribeTokenFor(email)` in `src/api/mockNotificationsApi.js` gives the token.
- The weekly summary (#187) comes next.

## SIN guide (#24)

**Start guided application** on the SIN task opens `/tasks/<id>/guide`: six steps, one per screen,
in the focused layout (no bottom navigation, Emergency icon kept), on the wireframes' layout
(pp. 30–35) with the client's six steps.

1. **Info:** what a SIN is, that applying is free, and the student's SIN deadline.
2. **Question:** "Do you have your study permit with the work condition?" **Yes, I have it**
   carries on. **Not yet** pauses the guide ("Paused at step 2", p. 32): **You need a study
   permit that lets you work**, with **Contact your international student office** (opens in a
   new tab; placeholder link until each school's office is known, Q13), **Go to Check your study
   permit** and **Back to the SIN task**. The SIN status doesn't change,
   and reopening the guide asks step 2 again.
3. **Question:** "How do you want to apply?" **Online** or **In person at a Service Canada
   office**.
4. **Checklist:** the SIN task's own documents. Ticks are the same ones as on the task page, and
   Next works even if not everything is ticked (it's a reminder, not a gate). Online adds "You
   also need a digital copy of each document to upload, under 5 MB each"; in person says to bring
   the originals.
5. **Link out:** online is **Apply online with Service Canada** with **Open the official page** in
   a new tab; in person is **Visit a Service Canada office** with the office's address, phone and
   today's hours (until the visit pack, #55) and **Find another Service Canada office**. Both say
   "We never ask for your SIN number, and we don't store it."
6. **Confirm you've applied:** **Finish guide** marks SIN **Applied** (only here: opening the guide
   or leaving half-way never changes the status). A green banner names what just unlocked (Open a
   bank account and File your taxes), with **Go to Open a bank account** and **Back to
   checklist**. We can't see the Service Canada application, so finishing means reaching the end
   of the guide.

- Every step has **Back** (off on step 1), **Next** (off until a question is answered) and **Save
  and finish later**, which saves and returns to the task. The task's button then says **Continue
  guide**, and the guide reopens on the saved step with the earlier answers.
- Going **Back** to step 3 and switching method changes steps 4 and 5 and keeps the study permit
  answer. Nothing is locked in until **Finish guide**.
- Every step shows "Source: … · Last checked …". Wording, links and dates in
  `backend/app/seed/data/guides.json` are placeholders until the content owner writes them (#24,
  Q13).
- The guide never has a text box, and the API only accepts the guide's own choices (`422`
  otherwise), so a SIN number can never be typed or stored (CLAUDE.md §8).
- The API enforces the rules in `src/guides/flow.js` (its copy is
  `backend/app/services/guide_flow.py`): a student with no study permit can't save steps 3–6 or
  finish (`409`), and finishing needs the last screen (`409` before it).
- Finishing goes through the normal status update, so the tasks that depend on SIN unlock at once
  (#20).
- #23: the guide always uses the backend, even with `VITE_USE_MOCK_API` on: it has no in-browser
  mock, so in mock mode the guide page can't load. The contract is at the top of
  `src/api/httpGuideApi.js`: `GET /api/v1/checklist/tasks/{id}/guide`, `PUT …/guide`
  `{step, answers}` and `POST …/guide/finish` → `{id, status, unlocked}`. The backend keeps the
  content in `guided_applications` / `guide_steps` (seeded from `backend/app/seed/data/guides.json`)
  and each student's progress in `student_guide_progress`. A step with `variesBy` shows the
  `variants` entry for that question's answer (`stepFor` in `src/guides/flow.js`). Page tests
  answer the endpoints with `src/test/fakeGuideBackend.js`, which serves that same file.

## Admin: Emergency contacts (A10, #118/#162)

The admin Emergency screens (#162, #174) use this contract (`src/admin-api/httpEmergencyAdminApi.js`). Admins keep each number on the Emergency page
correct, each with a verified date. All routes need an admin (`401` signed out, `403` for a
student).

| Endpoint | Success | Errors |
|---|---|---|
| `GET /api/v1/admin/emergency-contacts` `?section=&school_id=` | `200 [row]`, turned-off rows included, in the page's section order with Halifax-wide rows before each school's | `422` unknown section |
| `POST /api/v1/admin/emergency-contacts` `{section, name, phone, school_id \| null, sort_order}` | `201 row`, verified now | `422` blank or over 255-character name, phone that isn't 3–30 characters of digits, spaces, `+ ( ) - .`, unknown section or school |
| `PUT /api/v1/admin/emergency-contacts/{id}` same body plus `mark_verified` | `200 row`; Save keeps the verified date, "Save & Mark Verified" (`mark_verified: true`) sets it to now | `404`, `422` as above |
| `PATCH /api/v1/admin/emergency-contacts/{id}/active` `{is_active}` | `200 row` | `404` |

`row` is `{id, slug, section, name, phone, school_id, school_short_name, sort_order,
last_verified_at, is_active, updated_at, updated_by_email}`. `school_id: null` means every student
sees it (911, 811, ...). Every save shows on `GET /api/v1/emergency` at once, and a number an admin
has saved is never overwritten by the seed when the API restarts. Numbers are turned off, not
deleted.

## Backend

Until the FastAPI auth endpoints exist, the app uses an in-browser mock (`src/api/mockAuthApi.js`)
that follows the same contract as `src/api/httpAuthApi.js`. The session is an HttpOnly cookie set by
the backend (30-day refresh cookie with `remember_me`, browser-session cookie without it).

| Endpoint | Success | Errors |
|---|---|---|
| `POST /api/v1/auth/signup` `{email, password, confirmPassword}` | `201 {email, is_verified}` (lowercased), signs in | `409` email can't be used (generic), `422` invalid |
| `POST /api/v1/auth/login` `{email, password, remember_me}` | `200 {email, is_verified}` | `401` generic, `429` + `Retry-After` after 10 failures in 15 min |
| `POST /api/v1/auth/refresh` | `200 {email, is_verified}`, replaces the refresh cookie | `401` session expired or logged out |
| `POST /api/v1/auth/logout` | `204`, clears the cookies | |
| `GET /api/v1/auth/me` | `200 {email, is_verified}` | `401` not signed in |
| `POST /api/v1/auth/verify-email` `{token}` | `200 {email, is_verified: true}` | `400` invalid, used or expired |
| `POST /api/v1/auth/resend-verification` `{email}` | `202` | `429` + `Retry-After` seconds during the 60 s cooldown |

The mock keeps only a salted PBKDF2 hash of each password, never the password itself.
`existing@example.com` / `abcd1234` is pre-registered (verified) so you can try log in and the
duplicate-email message. The mock prints the verification link to the browser console; open it to
verify. To call the real backend (proxied from `/api` to `localhost:8000`), set
`VITE_USE_MOCK_API=false` in `.env.local`.

Server-side rules the backend must enforce: lowercase email, Argon2id/bcrypt password hash, generic
401 for any bad credentials, 15-minute lockout after 10 failures in 15 minutes, 24 h single-use
verification link, 60 s resend limit, no reminder emails until verified.

## Admin: Guides (A9, #110)

No admin screens yet; the backend is built. Admins edit a guided application (the SIN guide, or a
new one for any task) as content, and the student guide player shows it on the next load without
a code change. All routes need an admin (`401` signed out, `403` for a student).

| Endpoint | Success | Errors |
|---|---|---|
| `GET /api/v1/admin/guides` | `200 [row]` by title, turned-off guides included | |
| `GET /api/v1/admin/guides/{id}` | `200 guide` | `404` |
| `POST /api/v1/admin/guides` `{task_id, ...guide body}` | `201 guide`, slug = the task's slug | `404` unknown task, `409` the task already has a guide, `422` as below |
| `PUT /api/v1/admin/guides/{id}` guide body | `200 guide`, `version` + 1 | `404`, `422` as below |
| `PATCH /api/v1/admin/guides/{id}/active` `{is_active}` | `200 guide`; off = no guide for students (404, no button) | `404` |

`row` is `{id, slug, task: {id, title}, title, step_count, is_active, version, updated_at}`; a
`guide` adds `{back_label, finished_message, finished_title, finished_body, steps}`. The guide
body is `{title, back_label, finished_message, finished_title, finished_body: [string], steps}`,
and `steps` (1 to 30, in order) have the shape `backend/app/seed/data/guides.json` uses:
`{id, type: info | question | checklist | link_out, title, body: [string], source: {label, url,
last_verified_at}}`, plus `options: [{value, label, pause?: {title, body, link?, task?: task slug},
goTo?: step id, finish?}]` for a question (2 to 6 fixed choices; no step type takes typed input,
so a SIN can never be entered), `items: "task_documents"` for a checklist, `link` for a link-out,
and optionally `showsPlace`, `variesBy` (an earlier question) with `variants` (one per choice that
carries on) and `finish` (last step only). Step ids and option values are lower case letters,
digits, `-` and `_`, up to 50 characters.

Saving checks the same rules as the seed, and a `422` names the step and the problem, e.g.
"guide sin step study-permit goes to unknown step not-a-step". Students whose saved progress no
longer fits the new steps start the guide again. The seed (`SEED_ON_START`) overwrites a guide
with the same slug, so turn seeding off once admins edit guides (CLAUDE.md §4a).

## Admin: Places (#56, A2)

All routes need an admin. Base path `/api/v1/admin/places`.

| Method | Path | Does |
| --- | --- | --- |
| GET | `/` | Every place by name, turned off ones too |
| POST | `/` | Add a place (201). Saved as verified |
| PUT | `/{id}` | Edit. `mark_verified: true` = Save & Mark Verified |
| PATCH | `/{id}/active` | `{"is_active": true/false}`. Places are never deleted |

Body (`PlaceIn`): `name`, `type`, `address` (required); `phone`, `website` (https), `notes`,
`typical_wait_minutes` (0 to 600), `school_ids` (empty = every school), `operating_hours`
(`{"mon": [{"opens": "08:30", "closes": "16:00"}], ..., "sun": []}`, up to 4 periods a day, no
overlap), `holiday_closures` (`[{"date": "2026-12-25", "name": "Christmas Day"}]`, one per date).

`type` is one of: `service_canada`, `access_nova_scotia`, `bank`, `clinic`, `school_office`,
`tax_clinic`, `campus`, `grocery`, `pharmacy`, `other`.

Errors: 401 not signed in, 403 not an admin, 404 `Place not found`, 409 `A place with that name
and address already exists`, 422 a rule is broken. A turned off place cannot be newly linked to
a task (422 `The place is turned off`); tasks already linked keep it.

## Admin: Feedback (#49, A6)

`/admin/feedback` ranks library tasks by how unhelpful students found them, from their **Was
this helpful?** answers (#59).

- **Ranking** table: Task · Thumbs up · Thumbs down · % helpful · Comments, least helpful first.
  Ties go to the task with more thumbs down, then by title. % helpful is a whole number rounded
  half up (1 of 8 is 13%). A turned-off task that still has feedback is marked **Turned off**.
- **Not enough data yet**: tasks with fewer than 3 responses, most responses first, then by title
  (every active task is listed, so 0 responses shows as —).
- Clicking a task opens `/admin/feedback/<id>`: its % helpful, the thumbs and response counts,
  and every comment newest first, marked **Helpful** / **Not helpful** with its date. Comments are
  anonymous: the API sends no student id, email or name. **Open in editor** goes to
  `/admin/tasks/<id>`; **All feedback** goes back.
- Personal tasks never appear (they have no feedback).
- Ranking rules: `src/admin/feedback.js`, the same as `backend/app/services/admin_feedback.py`.
- Backend contract (`src/admin-api/httpFeedbackAdminApi.js`): `GET /api/v1/admin/feedback` →
  `{min_responses, ranked: [row], not_enough_data: [row]}`, `GET /api/v1/admin/feedback/tasks/{id}`
  → row plus `comments: [{is_helpful, comment, updated_at}]`, where row is `{task: {id, title},
  is_active, helpful, not_helpful, responses, percent_helpful, comment_count}`. 401 signed out, 403
  for a student, 404 for an unknown task.
- The mock (`src/admin-api/mockFeedbackAdminApi.js`) shows sample answers on the admin mock's tasks,
  because the student and admin mocks number tasks differently; that keeps Open in editor on the
  right task.
