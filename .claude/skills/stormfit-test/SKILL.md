---
name: stormfit-test
description: Run StormFit checks for a change or write focused Jest and pgTAP tests for new behavior and bug fixes.
---

Use the user's request to select the scope. For a test run, run existing tests without editing files. For an authoring request, identify the expected observable behavior from the request and SPEC.md, check existing coverage, then add the smallest test that exercises the actual implementation.

For "my changes", inspect staged, unstaged and relevant untracked files. For a branch or PR, also inspect its committed diff from the merge base with the target branch. A named feature or file narrows the scope.

- Mobile behavior: follow the Jest setup in apps/mobile and nearby __tests__ examples. Assert observable results through the production entry point. Run an individual test from the repo root with `npm test -w @stormfit/mobile -- --runTestsByPath <path-relative-to-apps/mobile> --runInBand`.
- Postgres migrations, policies and event delivery: follow the SQL tests in supabase/tests. For access rules, cover the allowed role and the relevant denied role. With Docker running, start the local database with `npx supabase db start` if needed and run `npx supabase test db`. Confirm the local schema includes the migration being tested before interpreting results.
- Acceptance criteria: when the change is a GitHub issue, write one test per Given/When/Then criterion, named after it, before or alongside the implementation.
- Keep tests deterministic: fixed UUIDs, dates and exercise data; inject the clock, id generator and db instead of mocking module internals. If logic is hard to test because it is tangled with React, SQLite or network, extract it into a pure function first and test that.
- Test modules through their public index.ts, never their internal files. UI tests cover a few key flows, not every detail.
- For a regression, demonstrate the test fails for the original behavior when practical. Preserve existing assertions unless the expected behavior changed.
- While working, run only the focused tests. Run `npm run check` from the repository root once before the PR or when asked to check the whole change; after a failure rerun only what failed. Database tests are a separate command. Report commands, outcomes, any checks that could not run, and the shortest command to rerun the relevant test.
