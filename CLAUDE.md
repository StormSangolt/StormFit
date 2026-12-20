# CLAUDE.md

Workout-tracking app (Hevy-like). Full spec in `SPEC.md` (source of truth for behavior) – read it before starting a new phase. Work items with acceptance criteria are GitHub Issues (label `fase-N`; new ideas get label `idé`): one issue = one branch = one PR, and the PR body says `Closes #N`. `TASKS.md` is only history. Start from the assigned issue and its build brief (comments); see «Arbeidsmåte».

## Arbeidsmåte (tokens)
- Trådregler (én tråd per milepæl, overlevering før pause, smal subagent-brief): se `docs/PLAN.md`, «Spare tokens».
- Start from the assigned issue and its build brief. The acceptance criterion is there; do not restate it. Run `gh issue list` only when planning or triaging `idé` issues.
- Read only the parts of SPEC.md the issue points to (see the contents list at the top). Read all of it only when the change touches several areas.
- Read the files the issue names plus what they import. Do not explore the rest of the repo; use grep when a file is missing.
- While working, run only the tests for what you change. Run `npm run check` once before the PR. After a failure, rerun only what failed. Do not rerun when no file changed.
- Cut long output (`--silent`, `| tail -n 30`). Do not paste whole logs.
- When you replace or remove something, grep for old parameters, return fields, translations and tests, and clean up in the same PR. Otherwise no cleanup outside the issue.
- Report briefly: what changed, which checks ran, the result. Clarity beats brevity: when something fails, include what failed, the command and the result.
- Third time you do the same multi-step thing by hand (gh queries, status checks, cleanup greps), propose a script in `scripts/` (deterministic work, short output) or a skill (judgment steps used rarely). Suggest it in the PR or issue; do not build it unasked.

## Stack
- `apps/mobile`: Expo + React Native + TypeScript (strict), expo-router, expo-sqlite + Drizzle.
- `supabase/`: migrations (SQL + RLS), pgTAP tests, config. Run locally with Supabase CLI.
- `services/contracts`: event/API types shared by app and services (the only shared code).
- npm workspaces monorepo. Use `npx expo install <pkg>` (from `apps/mobile`) for app deps.

## Commands (from repo root)
- `npm run check`: typecheck + lint + i18n key check + jest. Run once before opening the PR (see «Arbeidsmåte»).
- `npm run db:start` / `npm run db:reset` / `npx supabase test db`: local DB, re-apply migrations, RLS tests.
- `npm run db:generate -w @stormfit/mobile`: generate a local SQLite migration after editing `apps/mobile/src/db/schema.ts`.

## Conventions
- Postgres migrations live in `supabase/migrations/`, named after the owning service (`*_workouts_*`, `*_social_*`, `*_hevy_*`, `*_events_*`). See `services/README.md`.
- Events are published only via `events.publish(name, payload)`; it fans out to one pgmq queue per consumer (`events.subscriptions`). Keep queue names in sync with `QUEUES` in contracts.
- Module boundaries are enforced by ESLint (`no-restricted-imports`): import `@/modules/<name>`, never `@/modules/<name>/<file>`.
- Expo changes fast: check the docs for the installed SDK version before using an Expo API.

## Rules
- Offline-first: workout logging must never depend on the network. Write to SQLite + outbox; sync later.
- Modules in `src/modules/<name>` expose a public `index.ts`. Never import another module's internals.
- Every table has RLS enabled with explicit policies. No service-role key in the app.
- Secrets (Hevy API keys) live server-side only (Supabase Vault). Never log them.
- Client-generated UUIDs for user data; sync is upsert/idempotent.
- Services (`services/*`) own their own Postgres schema. No cross-schema reads, writes or joins; communicate via versioned, idempotent events (pgmq) or the owning service's API. Shared code only in `services/contracts`.
- No hardcoded UI strings: use i18next keys, and add every key to both `nb` and `en`.
- Small, reviewable steps; one feature or bug fix per change. Build one phase at a time and stop for review between phases.
- Flow changes update `docs/ARCHITECTURE.md` in the same PR: boot/auth flow, outbox/push/pull order or conflict rules, synced tables or entities, module boundaries, or server schemas/events.
- For new behavior, test an observable acceptance criterion. For bug fixes, add a regression test when practical.
## Errors
- Expected failures (not found, not allowed, invalid input, no network) are return values, not exceptions: return a typed result such as `{ ok: false, code }`. Throw only for bugs.
- Shared base in `@/lib/result` (the `AppError` type, `Result`, helpers) and `@/lib/log`. Each module defines its own errors in `src/modules/<name>/errors.ts` with its own prefix, `SP-<MODULE>-<NNN>` (e.g. `SP-WORKOUT-001`), with a one-line meaning, and exports them via its `index.ts`. A test checks that all codes are unique. Never reuse a code.
- Log through the central logger (`@/lib/log`), never `console.*` directly; it is the one place to plug in crash reporting later. Never log secrets or personal data.
- Each screen is wrapped in an error boundary that shows a friendly error page with the code and «Prøv igjen», instead of the red crash screen.
- Functions called from Reanimated styles or gestures on the UI thread must be worklets (`'worklet'` as the first statement).

## Testability
- Put domain logic (set fields per exercise type, rest time, volume, previous sets, muscle counts, 1RM) in pure functions without React, SQLite or network.
- Pass dependencies in (db, clock, id generator, network/Supabase client) instead of importing singletons inside logic, so tests can use an in-memory db and a fixed clock.
- Modules talk only via their public `index.ts` and events; test a module through that API.
- Use fixed test data (fixed UUIDs, dates and exercises); no randomness or wall-clock time in tests.
- Write tests as Given/When/Then, one test per acceptance criterion in the GitHub issue, named after it.

- Use the stormfit-test skill to run relevant checks or add missing coverage. Report which checks ran and their results.

## CI
- One required check, `CI OK`. Jobs run by folder: `Docs check` runs when a `*.md` file changes; `Migrations + RLS tests` runs when `supabase/`, `services/` or `.github/workflows/` change; app checks run when any non-`.md` file changes. Do not gate merges on per-file test selection.

## Docs
- Plan, rekkefølge og arbeidsflyt: `docs/PLAN.md`.
- Keep `README.md` short (~60 lines max): what the app is, local quickstart, checks, repo layout and links.
- Put operational runbooks (cloud Supabase, key rotation, APK builds, EAS Update, one-off scripts) in `docs/OPERATIONS.md`, never in `README.md`.
- Do not add version history or one-time setup steps that are already done to `README.md`.

## Approvals and merging
- Docs/plan-only PRs (no code): merge yourself once CI is green.
- Test-only PRs: run `npm run pr:guard -- <PR>`; when it reports `auto-merge ok` and CI is green, merge yourself. The guard allows only test files (`__tests__/`, `*.test.*`, `supabase/tests/`), refuses removed tests without replacement and new `.skip`/`.only`, and requires the app CI job to have passed.
- Code PRs (everything else): collect them per milestone and ask the user for one yes for the batch after they have tried it on the phone. Before each merge in a batch, rebase on the new `main` and wait for green CI.

## Independent review before the phone test
- Before asking the user to test a code PR on the phone, a subagent with empty context reviews it. It gets only the PR diff, the issue and the rules (this file and the user's project rules), and may read the files the diff touches.
- It applies to PRs that touch sync, outbox, schema, migrations, auth or data flow – decide by the files in the diff, not only by the label. UI-only PRs get one Claude check (diff + issue + rules; see `docs/PLAN.md`).
- It sorts findings as high (data loss or corruption, broken sync, acceptance criteria not met), medium or low. Fix every high finding and review again until there are none. List medium and low findings in the PR description, with what was checked.
- It also checks whether the diff changes flow (see `docs/ARCHITECTURE.md`) and whether that file was updated.
- Why: the author knows what the code is meant to do and reads past gaps. A reviewer with only the diff, issue and rules judges what is actually there. That catches sync-order and data-loss bugs before the user spends time on the phone (#172–#178 were found only after PR 162–164 were merged).

## Evidence and periodic review
- UI PRs include before/after screenshots (or one sentence on why not); sync/db PRs include a short before/after test or test output in the PR body.
- At the end of each milestone, or about every 50 PRs, one whole-codebase review runs; findings become issues. Details: `docs/PLAN.md`, «Bevis i PR og fast revisjon».

## Milestones
- A milestone is one approval batch with a goal the user can check on the phone. Only issues needed for that goal go in it.
- Before asking for the batch yes, use the `stormfit-milestone` skill (phone check and merge steps).

## Communication
- The user is Norwegian; reply in Norwegian. Code, identifiers and commit messages in English.
- Commits and PRs are authored by the user only: no Co-Authored-By, Claude-Session or other Claude/AI attribution lines in commit messages or PR descriptions.
- Be direct and push back on bad ideas.
