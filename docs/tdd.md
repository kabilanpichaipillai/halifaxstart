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

| Issue | Behaviour under test | Red (test) | Green (code) | Refactor | Author |
|---|---|---|---|---|---|
| #107 | Dependency loop detection (`find_cycle` returns the loop as a path) | `b73c589` | `fdddb5f` | | Daryl Narh |
| #107 | Task library tables, repeatable loader, seed rules, refused loops | `29e231d` | `8ddb369` | | Daryl Narh |
| #138 | Checklist visibility, due dates and locks (pure rules) (!31) | `59cd040` | `809cfaa` | | Daryl Narh |
| #138 | Checklist API: filtering, dates, locks/unlocks, Applied, personal tasks (!31) | `1e205e5` | `4c745a9` | | Daryl Narh |
| #151 | Emergency page follows the student's school and home country (!39) | `436998d` | `e6819e1` | `65f44dc` | Daryl Narh |
| #152 | Downgrades never drop an index a foreign key needs (!40) | `290b198` | `4e56566`, `9da7706` | | Daryl Narh |
| #153 | Edit and delete personal tasks (!41) | `656dc34` | `614989f` | | Daryl Narh |
| #154 | Task page and document ticks (!42) | `6ea8545` | `5679dc7` | | Daryl Narh |
| #169 | Ask page (#57): starter questions, source chips to the right task/place, conversation kept, box disabled while loading, Retry, daily limit, place page | `RED_HASH` | `GREEN_HASH` | | Kabilan Chinnaiyan Pichai Pillai |
| #170 | Conversation kept in the database: reopen after signing in, New conversation keeps the old one, per-student, 401/403, 500-character limit, SIN refused and never stored, sources only from the student's checklist | `RED_170_API` | `GREEN_170_API` | | Kabilan Chinnaiyan Pichai Pillai |
| #170 | Ask page shows why a question was refused (SIN) without Retry or repeating it; mock refuses a SIN too | `RED_170_UI` | `GREEN_170_UI` | | Kabilan Chinnaiyan Pichai Pillai |
| #64 | Consulates seeded for every country with an embassy in Canada (the 15 Group 6 named keep the office serving Nova Scotia, all in Canada, complete safe details): India student sees India's consulate, a country with no embassy here (Botswana, Iran) gets none, `consulates` list by name without inactive rows; "All consulates" box: collapsed rows, tap to show/hide, one at a time, search by country or city, offline | `RED_64` | `GREEN_64` | | Sabrina Hehar |

An MR number after the behaviour means that cycle was still in review when it was recorded; its
hashes don't change when the MR merges, because we merge with merge commits (no squash or rebase).
