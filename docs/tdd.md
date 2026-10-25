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
| | | | | | |
