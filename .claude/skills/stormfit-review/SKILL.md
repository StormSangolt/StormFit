---
name: stormfit-review
description: Independent review of a StormFit PR (sync, outbox, schema, migrations, auth or data flow) by a subagent with empty context, with findings sorted high/medium/low. Use before asking the user to test a code PR on the phone.
---

Run the review in a subagent with empty context (general-purpose), and set `model` to another model than the one that wrote the change (Opus wrote it: `sonnet`; otherwise: `opus`). It must not get this conversation. Give it only:
- the PR number and the commands `npm run pr:brief -- <PR>` (files, areas, review reason), `gh pr diff <PR>` and `npm run issue:brief -- <issue>`;
- the rules: `AGENTS.md` and `CLAUDE.md`;
- permission to read the files the diff touches (plus what they import when needed), nothing else;
- read-only: no edits, pushes or PR comments; answer in under 300 words with file:line.

Ask it to check, where the diff touches them:
- Acceptance criteria in the issue: each one met and tested (Given/When/Then, named after the criterion).
- Offline-first and sync: writes go to SQLite + outbox in one transaction; upserts are idempotent; push/pull order and conflict rules in `docs/ARCHITECTURE.md` still hold; pull deletes only tombstoned rows; no data loss on restart, retry or partial failure.
- Database: RLS with explicit policies and a pgTAP test for every new table or function; no cross-schema access; events via `events.publish` with queue names matching `QUEUES`.
- Migrations: never edit a merged one (except the labelled `migration-edit` case); timestamps newer than main.
- Errors, logging, i18n: typed results with `SP-*` codes, `@/lib/log`, keys in both `nb` and `en`.
- Public repo: no Hevy data, real exports, secrets or personal data.
- Whether `docs/ARCHITECTURE.md` needed an update and got it.

Findings: **high** (data loss or corruption, broken sync, security/RLS, acceptance criteria not met), **medium**, **low**, each with file:line and why, plus a line on what was checked and found fine.

Before or alongside the subagent, run the deterministic checks yourself and include the results: `npm run check:migrations`, `npm run check:public`, `npm run pr:status -- <PR>`, and the focused tests or `npx supabase test db` for what changed.

After: fix every high finding and run the review again until there are none. Put medium and low findings in the PR description under «Review», with what was checked. UI-only PRs need one short check (diff + issue + rules), also by the other model; one subagent can take several UI PRs.
