# TDD evidence

The course rubric asks for the commit hashes that show we followed test-driven development. Each
row below is one red → green (→ refactor) cycle: the test was committed **before** the code that
makes it pass. Add your row when the MR merges, so the list never has to be rebuilt at the end.

## How to record a cycle

1. **Red:** write the failing test(s) and commit them alone: `test(#NN): <behaviour>`. Run the
   tests and note that they fail (`pytest` from `backend/`, `npm test` from `frontend/`).
2. **Green:** write the smallest code that passes them and commit it: `feat(#NN): ...` or
   `fix(#NN): ...`.
3. **Refactor (optional):** tidy up with the tests still green: `refactor(#NN): ...`.
4. Keep these as separate commits in the MR (don't squash them into one) and add a row below with
   the short hashes from `git log --oneline`.

To check a row: `git show <red hash> --stat` should list only test files, and the tests fail at
that hash but pass at the green hash.

## Cycles

| Issue | Behaviour under test                                                                                                                                                                                                                                                                                                                                                                                                        | Red (test)    | Green (code)         | Refactor  | Author                           |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------- | --------- | -------------------------------- |
| #107  | Dependency loop detection (`find_cycle` returns the loop as a path)                                                                                                                                                                                                                                                                                                                                                         | `b73c589`     | `fdddb5f`            |           | Daryl Narh                       |
| #107  | Task library tables, repeatable loader, seed rules, refused loops                                                                                                                                                                                                                                                                                                                                                           | `29e231d`     | `8ddb369`            |           | Daryl Narh                       |
| #138  | Checklist visibility, due dates and locks (pure rules) (!31)                                                                                                                                                                                                                                                                                                                                                                | `59cd040`     | `809cfaa`            |           | Daryl Narh                       |
| #138  | Checklist API: filtering, dates, locks/unlocks, Applied, personal tasks (!31)                                                                                                                                                                                                                                                                                                                                               | `1e205e5`     | `4c745a9`            |           | Daryl Narh                       |
| #151  | Emergency page follows the student's school and home country (!39)                                                                                                                                                                                                                                                                                                                                                          | `436998d`     | `e6819e1`            | `65f44dc` | Daryl Narh                       |
| #152  | Downgrades never drop an index a foreign key needs (!40)                                                                                                                                                                                                                                                                                                                                                                    | `290b198`     | `4e56566`, `9da7706` |           | Daryl Narh                       |
| #153  | Edit and delete personal tasks (!41)                                                                                                                                                                                                                                                                                                                                                                                        | `656dc34`     | `614989f`            |           | Daryl Narh                       |
| #154  | Task page and document ticks (!42)                                                                                                                                                                                                                                                                                                                                                                                          | `6ea8545`     | `5679dc7`            |           | Daryl Narh                       |
| #24   | SIN guide: one step at a time with Back, Next and Save and finish later; no study permit pauses it and never reaches the application step; only the guide's own choices are accepted, so a SIN can never be saved; finishing marks SIN Applied and unlocks Open a bank account                                                                                                                                                | `4d596b8`     | `5511c37`            |           | Kanika Gogna                     |
| #24   | SIN guide follows the wireframes (pp. 30–35): "Not yet" pauses at step 2 and links the study permit task; document ticks shared with the task page; the office's details; the official page; "Did you submit?" finishes or goes back; the task button becomes Continue guide                                                                                                                                                   | `320646d`     | `4ba01ed`            |           | Kanika Gogna                     |
| #24   | Study permit question asks for the work condition; "Not yet" links the international student office                                                                                                                                                                                                                                                                                                                        | `c981728`     | `ea89f3a`            |           | Kanika Gogna                     |
| #23   | Guided applications on the backend: engine rules (pause, go to, finish, reachable steps, only the guide's own answers), seeded guides refused when invalid, GET/PUT progress per student, finish marks the task Applied and lists what unlocked, 404 for a task without a guide or not on the checklist                                                                                                                    | `f2c4249`     | `bb227ba`            |           | Kanika Gogna                     |
| #24   | Online or in person (client's six steps): documents and the application step follow the method, switching keeps the permit answer, only Finish guide on the confirmation screen marks SIN Applied (409 from any other step), variants checked against the question's choices; the guide always uses the backend                                                                                                                 | `d59490d`     | `490f9fa`            |           | Kanika Gogna                     |
| #170  | Conversation kept in the database: reopen after signing in, New conversation keeps the old one, per-student, 401/403, 500-character limit, SIN refused and never stored, sources only from the student's checklist                                                                                                                                                                                                          | `11ab8c8`     | `8945f01`            |           | Kabilan Chinnaiyan Pichai Pillai |
| #170  | Ask page shows why a question was refused (SIN) without Retry or repeating it; mock refuses a SIN too                                                                                                                                                                                                                                                                                                                       | `ec751d9`     | `df391b9`            |           | Kabilan Chinnaiyan Pichai Pillai |
| #64   | Consulates seeded for every country with an embassy in Canada (the 15 Group 6 named keep the office serving Nova Scotia, all in Canada, complete safe details): India student sees India's consulate, a country with no embassy here (Botswana, Iran) gets none, `consulates` list by name without inactive rows; "All consulates" box: collapsed rows, tap to show/hide, one at a time, search by country or city, offline | `ca23b65`     | `b2c6f72`            |           | Sabrina Hehar                    |
| #64   | "All consulates" box lists only the 15 countries Group 6 named (by name, no inactive rows); a student from any other seeded country (e.g. Germany) still sees their own consulate                                                                                                                                                                                                                                           | `c3407f8`     | `cbc7c67`            |           | Sabrina Hehar                    |
| #64   | Search in the "All consulates" box finds any of the 122 seeded countries by name or city, while an empty search still lists only the 15; the API sends every record plus `featured_country_codes`                                                                                                                                                                                                                           | `9ac9b20`     | `9f8d5e6`            |           | Sabrina Hehar                    |
| #173  | Ask answers from an OpenRouter model (!75): grounded in the student's checklist only, invented source ids dropped, links stripped, advice redirect, no-info message without calling the model, JSON read from a code fence; client sends key and model, retries a 5xx once, 429/timeout/bad body become a clean error, logs never hold the key or prompt; 503, nothing saved, so Retry works; keyword answers if no key     | `e2f8a01`     | `359c349`            |           | Kabilan Chinnaiyan Pichai Pillai |
| #121 | Admin Tasks API (!77): list, view, create, edit, turn on or off, mark verified; admin only; deadline, document, link and dependency rules; a dependency loop is refused and named; admin queries never read personal tasks | `4c173f4` | `3f9c19e` | | Ifeyinwa Jide-Ebeogu |
| #121 | Admin Tasks screens (!78): list, add, edit, turn on or off, mark verified | `c093a6f` | `f60e948` | | Ifeyinwa Jide-Ebeogu |
| #174 | Admin Emergency screens (!82): list, add, edit, turn on or off, mark verified | `0ecab96` | `4a31bec` | | Ifeyinwa Jide-Ebeogu |
| #173  | With OpenRouter on, the four starter questions keep their fixed answers without calling the model ("Where is the nearest Service Canada?" had become "no verified information"); other questions still go to the model (!84)                                                                                                                                                                                                | `5c6d61d`     | `055acca`            |           | Kabilan Chinnaiyan Pichai Pillai |
| #173  | The assistant is given an office's hours for every day (closed days say closed, days missing from the data are left out, lunch breaks list both periods) and its holiday closures from today to 60 days ahead, in Halifax time; Halifax Service Canada Centre seeded from the official office page and linked to the SIN task (!85)                                                                                         | `e5ce367`     | `40a7f37`            |           | Kabilan Chinnaiyan Pichai Pillai |
| #176  | Refactor only, no behaviour change (!88): the session cookie helpers moved from auth.py to a public app/api/session_cookies.py, so admin sign-in no longer uses a private helper (DPy Deficient encapsulation fixed). All existing auth and admin tests pass unchanged; no new tests, so not a red/green cycle                                                                                                              | —             | —                    | `460ea5a` | Kabilan Chinnaiyan Pichai Pillai |
| #176  | Refactor only, no behaviour change (!88): the "not used and not expired" rule for email links and invites moved onto EmailToken/OrganisationInvite.is_usable. All existing tests pass unchanged; the 8 is_usable tests were written with the refactor, not before it, so not a red/green cycle                                                                                                                              | —             | —                    | `1477465` | Kabilan Chinnaiyan Pichai Pillai |
| #177  | Refactor only, no behaviour change (!90): magic numbers named (httpx.codes, MS_PER_SECOND, _SHORT_WORD_LENGTH) and _require_real_secret_outside_dev shortened; DPy implementation smells 145 -> 137. Behaviour pinned first by characterisation tests (aa53c24, passing when written, so not a red step); all tests pass unchanged                                                                                          | —             | —                    | `3aba7e5` | Kabilan Chinnaiyan Pichai Pillai |
| #177  | Refactor only, no behaviour change (!90): _check_answers, _check_task_rows, google_callback and _place_text split into helpers, read_id_token's condition named; DPy 137 -> 132. Behaviour pinned first by characterisation tests (aa53c24, passing when written, so not a red step); all tests pass unchanged                                                                                                              | —             | —                    | `e124930` | Kabilan Chinnaiyan Pichai Pillai |
| #177  | Refactor only, no behaviour change (!90): google_callback and create_invite take one Mailer and a GoogleCallback dependency (OpenAPI unchanged); DPy 132 -> 130. Behaviour pinned first by characterisation tests (aa53c24, passing when written, so not a red step); all tests pass unchanged                                                                                                                              | —             | —                    | `8ea2dcc` | Kabilan Chinnaiyan Pichai Pillai |
| #113 | cover the schools admin mock API | `f99bfac` | `51e46b9`, `c415f70` |  | Iphie |
| #155 | specify saving the display name | `6c65853` | `1017f69` |  | Daryl Bubune Atito Narh |
| #155 | specify saving the display name in the app | `e0ee294` | `b410a91` | `a2ad1bd` | Daryl Bubune Atito Narh |
| #04 | expect sign-up to send confirmPassword | `f81cb25` | `8e586ad` |  | Kabilan Chinnaiyan Pichai Pillai |
| #64 | consulates admin API and reseed rules | `2971884` | `673be7f` |  | heharsabrina |
| #64 | admin consulates pages, fresh Emergency | `ad5e7b2` | `e9abafe` |  | heharsabrina |
| #175 | specify the DPy smell report | `66afdfa` | `b97345e` |  | Kabilan Chinnaiyan Pichai Pillai |
| #175 | read DPy 0.0.7 smell reports too | `085bcaa` | `40794cc`, `4dea064` |  | Kabilan Chinnaiyan Pichai Pillai |
| #149 | Not allowed page for students (tests and code in one commit) | n/a | `b00ffeb` | | Iphie |
| #158 | Admin login route (tests and code in one commit) | n/a | `e7d7eee` | | Iphie |
| #160 | Admin Schools endpoints (tests and code in one commit) | n/a | `a05ffdf` | | Iphie |
| #160 | Real Schools admin client (tests and code in one commit) | n/a | `5a860c1` | | Iphie |
| #114 | Organisations endpoints (tests and code in one commit) | n/a | `1c4d55d` | | Iphie |
| #114 | Organisations admin screens and mock/real clients (tests and code in one commit) | n/a | `dd7377a` | | Iphie |
| #114 | Invite sign-up and Org badge (tests and code in one commit) | n/a | `9853296` | | Iphie |
| #145 | expose is_admin in the login response (tests and code in one commit) | n/a | `dbf9b9a` |  | Iphie |
| #147 | add create-admin script (tests and code in one commit) | n/a | `d74bb49` |  | Iphie |
| #04 | add signup flow and CI pipeline (tests and code in one commit) | n/a | `01f1235` |  | Kabilan |
| #05 | add email sign-in with auth context and guards (tests and code in one commit) | n/a | `297d64c` |  | Kabilan |
| #05 | updated the UI based on latest wireframe (tests and code in one commit) | n/a | `483940d` |  | Kabilan |
| #06 | made changes for latest wireframe (tests and code in one commit) | n/a | `69ae319` |  | Kabilan |
| #09 | add forgot/reset password flow (tests and code in one commit) | n/a | `762ee4d` |  | Kabilan |
| #10 | add Google sign-in to sign up and email login page (tests and code in one commit) | n/a | `5e980a0` |  | Kabilan |
| #10 | pick a Google account before signing in (tests and code in one commit) | n/a | `7e58391` |  | Kabilan |
| #127 | add sign-up and email verification API (tests and code in one commit) | n/a | `3a67f64` |  | Kabilan |
| #136 | add email login API (tests and code in one commit) | n/a | `0c842af` |  | Kabilan |
| #173 | office hours reach the assistant | `e5ce367` | `40a7f37`, `9ab181e` |  | Kabilan |
| #? | require email activation before using the app (tests and code in one commit) | n/a | `5d6a8e8` |  | Kabilan |
| #130 | add emergency contacts API and seed (tests and code in one commit) | n/a | `1fc7ce2` |  | Daryl |
| #131 | add consulate lookup to emergency API (tests and code in one commit) | n/a | `35f4ba7` |  | Daryl |
| #132 | add onboarding and schools API (tests and code in one commit) | n/a | `c3e7f53` |  | Daryl |
| #138 | specify the checklist API | `1e205e5` | `4c745a9`, `802a242` |  | Daryl |
| #117 | add emergency page with offline support (tests and code in one commit) | n/a | `fa7cf6b` |  | Sabrina |
| #117 | show name and number only on emergency rows (tests and code in one commit) | n/a | `122fadf` |  | Sabrina |
| #119 | add consulate section to emergency page (tests and code in one commit) | n/a | `50e673f` |  | Sabrina |
| #139 | add a task form on the checklist (tests and code in one commit) | n/a | `3e73266` |  | Sabrina |
| #140 | add personal task details page (tests and code in one commit) | n/a | `e39337e` |  | Sabrina |
| #141 | add task details page (tests and code in one commit) | n/a | `016f247` |  | Sabrina |
| #141 | add status selector to the task page (tests and code in one commit) | n/a | `4c0561a` |  | Sabrina |
| #141 | add Start guided application button for SIN (tests and code in one commit) | n/a | `d2a7f13` |  | Sabrina |
| #141 | add Mark done with Undo to the task page (tests and code in one commit) | n/a | `38a2936` |  | Sabrina |
| #141 | add status selector to personal tasks (tests and code in one commit) | n/a | `fe6e8f5` |  | Sabrina |
| #141 | add edit and delete to personal tasks (tests and code in one commit) | n/a | `f951629` |  | Sabrina |
| #17 | add checklist home screen (tests and code in one commit) | n/a | `e5a9f25` |  | Sabrina |
| #17 | open Explore and Later groups by default (tests and code in one commit) | n/a | `33ff1bd` |  | Sabrina |
| #20 | ask before opening a locked task (tests and code in one commit) | n/a | `811f6af` |  | Sabrina |
| #129 | connect onboarding pages to the backend API (tests and code in one commit) | n/a | `abe8b50` |  | Kanika |
| #13 | add student onboarding UI (tests and code in one commit) | n/a | `7775a58` |  | Kanika |
| #14 | add edit my answers page (tests and code in one commit) | n/a | `76f9315` |  | Kanika |
| #14 | save profile answers through the API (tests and code in one commit) | n/a | `e2f8a9a` |  | Kanika |
| #143 | add the HfxStart loader to loading screens (tests and code in one commit) | n/a | `f1bc3f0` |  | Kanika |
| #143 | move the main links into the header (tests and code in one commit) | n/a | `c88ff07` |  | Kanika |
| #23 | specify the guide engine and endpoints | `f2c4249` | `bb227ba`, `728efd8` |  | Kanika |
| #24 | follow the wireframe steps for the SIN guide | `320646d` | `4ba01ed`, `831a154` |  | Kanika |
| #161 | ESLint GitLab Code Quality formatter: empty report, repository-relative paths, severities, parse errors, stable fingerprints (!69) | `f6b5746` | `b947cd5` |  | Daryl Narh |
| #168 | Checklist urgency from the server: Do now within 7 days or overdue, deadline colours at 3 days, progress counts, on the checklist and task page (!67) | `ce0f9c7`, `d35d77b` | `fdb05c5` |  | Daryl Narh |
| #55 | Place page and visit pack: opening hours on one Halifax day with holidays applied, `GET /places/{id}` (404 inactive/unknown, 401), visit pack with shared ticks, today/tomorrow, official link fallback, campus directions (none for Other), 404 without an office (!71) | `51f4dfe` | `bc64ce1` |  | Daryl Narh |
| #118 | Emergency contacts admin (A10): admin-only list/add/edit/turn off, verified dates, validation, student page follows, reseed keeps admin edits (!68) | `9262034` | `9258e05` |  | Daryl Narh |
| #59 | Was this helpful?: one answer per student per task, shown on return, changing it replaces it, trimmed comment up to 500 characters (499/500/501), SIN refused and not stored, thumb required and boolean, 404 for tasks that don't apply and personal tasks, 409/401 | `6ec6bcf` | `2678853` |  | Daryl Narh |
| #48 | Report a problem and the A5 queue: four reasons need no comment, Other needs one, 1000/1001 characters, SIN refused, reporting again updates the open report, a handled one starts a new report; Open/Resolved/Dismissed tabs without the reporter, Resolve/Dismiss record who and when, Hide deactivates the task, 409 twice, 403/404/422 | `1bf3160` | `f12457f` |  | Daryl Narh |

n/a in the Red column: the tests were committed together with the code in the Green commit.

An MR number after the behaviour means that cycle was still in review when it was recorded; its
hashes don't change when the MR merges, because we merge with merge commits (no squash or rebase).

**Not listed: #169 (Ask page, first version).** Its tests (`AskPage.test.jsx`,
`mockAssistantApi.test.js`, `PlacePage.test.jsx`) were committed together with the code in one
commit, `5f2c638`, so there is no separate red commit to cite. The tests exist and pass, but that
change doesn't count as test-first. Later Ask work follows the cycle: #170 and #173 above.
