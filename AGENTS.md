# AGENTS.md

Shared rules for every coding agent (Claude, Codex, Gemini, Copilot) and for humans. Claude-only additions are in `CLAUDE.md`. Workflow, milestones and token rules: `docs/PLAN.md`. Behavior: `SPEC.md` (read only the sections the issue points to). Flows: `docs/ARCHITECTURE.md`.

## Project
Offline-first workout tracker (Hevy-like), npm workspaces:
- `apps/mobile`: Expo + React Native + TypeScript (strict), expo-router, expo-sqlite + Drizzle, i18next. Add deps with `npx expo install <pkg>` from `apps/mobile`. Expo changes fast: check the docs for the installed SDK before using an Expo API.
- `supabase/`: migrations (SQL + RLS), pgTAP tests, config.
- `services/contracts`: event/API types shared by app and services (the only shared code).

## Commands (repo root)
- `npm run check`: typecheck, lint, i18n keys, docs check, public-repo guard, Jest and script tests. Run once before the PR.
- `npm run db:start` / `npm run db:reset` / `npx supabase test db`: local DB, re-apply migrations, pgTAP.
- `npm run db:generate -w @stormfit/mobile`: local SQLite migration after editing `apps/mobile/src/db/schema.ts`.
- Helper scripts (PR status, merge, guards): `docs/OPERATIONS.md`, «Hjelpescripts».

## How to work
- One issue = one branch = one PR; the PR body says `Closes #N`. Start from the issue and its build brief (`npm run issue:brief -- <N>`) and respect «Ikke gjør». New ideas become issues with label `idé`.
- Read `docs/CODEMAP.md` (every app file in one line, plus module exports) before searching the code. Then read the files the issue names plus what they import; grep only when something is still missing. Do not explore the rest of the repo.
- Run focused tests while working; after a failure rerun only what failed. Cut long output.
- When you replace or remove something, grep for old parameters, return fields, translations and tests and clean up in the same PR. No other cleanup outside the issue.
- Small, reviewable steps. Do not stack PRs on each other.
- Flow changes update `docs/ARCHITECTURE.md` in the same PR: boot/auth, outbox/push/pull order or conflict rules, synced tables, module boundaries, server schemas or events.
- The third time you do the same multi-step thing by hand, propose a script in `scripts/` (deterministic, short output). Do not build it unasked.
- Docs: `README.md` stays short (~60 lines); runbooks go in `docs/OPERATIONS.md`.

## Rules
- Offline-first: workout logging never depends on the network. Write to SQLite + outbox and sync later. Client-generated UUIDs; sync is upsert and idempotent. Weights are stored in kg; kg/lbs is display only.
- Modules in `src/modules/<name>` expose a public `index.ts`. Import `@/modules/<name>`, never another module's internals (ESLint enforces it).
- Every table has RLS with explicit policies and a pgTAP test. No service-role key in the app. Secrets (Hevy keys) live server-side only (Supabase Vault) and are never logged.
- Services own their Postgres schema: no cross-schema reads, writes or joins. They talk via versioned, idempotent events: `events.publish(name, payload)` fans out to one pgmq queue per consumer; keep queue names in sync with `QUEUES` in contracts.
- Migrations live in `supabase/migrations`, named after the owning service (`*_workouts_*`, `*_social_*`, `*_hevy_*`, `*_events_*`). Never edit a merged migration; add a new one with a timestamp newer than the latest on `main`. Only exception: removing data that must not be published, with independent review and the PR label `migration-edit`. `npm run check:migrations` enforces this in CI.
- No hardcoded UI strings: use i18next keys and add each key to both `nb` and `en`.
- This repo is public. Never commit Hevy data (`hevy-exercises.json` or its rows), real workout exports, secrets or personal data (see `NOTICE`).

## Errors and logging
- Expected failures (not found, not allowed, invalid input, no network) are return values such as `{ ok: false, code }` (`@/lib/result`). Throw only for bugs.
- Each module defines its codes in `src/modules/<name>/errors.ts` as `SP-<MODULE>-<NNN>` with a one-line meaning, exported via `index.ts`. Never reuse a code.
- Log through `@/lib/log`, never `console.*`. Never log secrets or personal data.
- Each screen has an error boundary with the code and «Prøv igjen». Functions run on the UI thread from Reanimated styles or gestures must be worklets (`'worklet'` first).

## Tests
- Domain logic (set fields, rest time, volume, previous sets, muscle counts, 1RM) lives in pure functions. Pass dependencies in (db, clock, id generator, network client).
- Fixed test data: fixed UUIDs, dates and exercises; no randomness or wall-clock time.
- Given/When/Then, one test per acceptance criterion, named after it. Bug fixes get a regression test when practical.

## UI choices (do not change without an explicit OK)
Weather look: the accent paints the whole screen in one tone (blue is the standard, not indigo), Archivo font, pressure map behind the screens, no outlines on cards; compact, calm UI. History only on Profile. Notes follow the exercise; rest time is per user and exercise. iOS and Android are equal: every change must work on both, from one codebase. Google and email/password sign-in, no Apple.

## PRs and merging
- No AI attribution (Co-Authored-By, «Generated with», session links) in commits, PRs or issues. Commits and PRs are authored by the user.
- Evidence: screenshots are optional; take them when the user or the agent finds them useful. UI PRs say what was tried on iOS and on Android, or «not tried». Sync/db PRs include a short before/after test output.
- A model never reviews its own change: work written by Opus is reviewed by Sonnet, and the other way round. The builder fixes the findings, so the reviewer stays independent.
- Review findings are high (data loss or corruption, broken sync, security/RLS, acceptance criteria not met), medium or low. Fix every high; list medium and low in the PR description.
- Docs-only PRs and test-only PRs (`npm run pr:guard -- <PR>` says `auto-merge ok`) may be merged when CI is green. Other code PRs fall in two groups:
  - Low risk (no sync, outbox, schema, migrations, auth, data flow, dependency or native changes, and no larger UI change): may be merged when CI is green and the other model's check has no open high findings. The user phone-tests them together per milestone; problems are fixed in a new PR.
  - Everything else: needs the user's yes, collected per milestone. Larger UI changes, sync and auth are phone-tested before the merge. When in doubt, use this group.
- Rebase on `main` and wait for new green CI before a merge only when the PR has conflicts, touches the same files as something merged after its last CI run, or contains migrations. The only required check is `CI OK`.
- Agents other than Claude do not touch sync, outbox, schema, migrations or auth (label `claude`): write it in the issue and stop.

## Communication
The user is Norwegian: reply in Norwegian. Code, identifiers and commit messages in English. Be direct and push back on bad ideas.
