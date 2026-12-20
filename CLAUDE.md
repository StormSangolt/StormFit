@AGENTS.md

# Claude-specific

- Skills: `stormfit-test` runs checks or adds missing coverage (report which checks ran and their results); `stormfit-milestone` before asking for a milestone yes.
- Independent review before the phone test, for PRs that touch sync, outbox, schema, migrations, auth or data flow (decide by the files in the diff): a subagent with empty context gets only the PR diff, the issue and the rules (`AGENTS.md`, this file), and may read the files the diff touches. It sorts findings by severity and checks whether `docs/ARCHITECTURE.md` needed an update. Fix every high and review again until none. UI-only PRs get one Claude check.
- Token rules: `docs/PLAN.md`, «Spare tokens» (one thread per milestone, handover before a pause, narrow subagent briefs). Read only what the issue needs.
- A whole-codebase review runs at the end of each milestone or about every 50 PRs; findings become issues (`docs/PLAN.md`).
