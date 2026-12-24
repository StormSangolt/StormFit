---
name: stormfit-milestone
description: Phone check and merge steps before asking the user for the milestone yes. Use when a milestone's PRs are green and ready for the batch approval.
---

1. Confirm every PR in the milestone has green CI and, for `claude`-labelled or data-flow PRs, an independent review with no open high findings (medium/low listed in the PR).
2. Fixed Android check on the phone (Expo Go): start a workout in airplane mode, log two sets, close the app completely, reopen it, finish the workout and check it in the history. If the local SQLite schema changed, also upgrade with an existing workout on the phone (install the old version, log, then load the new one).
3. Ask the user for one test on the phone, with a short list of what to try. Wait for an explicit yes (card or text).
4. Merge in order. Rebase and wait for new CI only when `AGENTS.md` requires it (conflicts, same files as a recent merge, migrations). Then `npm run merge:pr` with an explicit squash message without AI attribution.
