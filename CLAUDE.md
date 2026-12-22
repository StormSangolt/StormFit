@AGENTS.md

# Claude-specific

- Skills: `stormfit-test` runs checks or adds missing coverage (report which checks ran and their results); `stormfit-milestone` before asking for a milestone yes.
- Independent review before the phone test, for PRs that touch sync, outbox, schema, migrations, auth or data flow (decide by the files in the diff; `npm run pr:brief -- <PR>` says which): use the `stormfit-review` skill (subagent with empty context: PR diff, issue, rules). Fix every high and review again until none. UI-only PRs get one short check. Both are done by another model than the one that wrote the change (`AGENTS.md`).
- Token rules: `docs/PLAN.md`, «Spare tokens» (one thread per milestone, handover before a pause, narrow subagent briefs). Read only what the issue needs.
- A whole-codebase review runs at the end of each milestone or about every 50 PRs; findings become issues (`docs/PLAN.md`).
