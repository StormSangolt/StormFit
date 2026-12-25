// Compact PR status: CI, review findings, merge state, attribution footer, issue label/milestone.
//   npm run pr:status -- 256 [257 ...]
// Uses the REST API only, so it works from the Mac and from cloud sessions.
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

const REPO = process.env.GH_REPO || 'StormSangolt/StormFit';
const api = (path) => JSON.parse(execFileSync('gh', ['api', `repos/${REPO}/${path}`, '--paginate', '--slurp'], { encoding: 'utf8', maxBuffer: 1 << 26 })).flat();
const one = (path) => JSON.parse(execFileSync('gh', ['api', `repos/${REPO}/${path}`], { encoding: 'utf8', maxBuffer: 1 << 26 }));

export function latestRuns(runs) {
  const byName = new Map();
  for (const run of runs) {
    const prev = byName.get(run.name);
    if (!prev) {
      byName.set(run.name, run);
      continue;
    }
    const newer =
      typeof run.id === 'number' && typeof prev.id === 'number'
        ? run.id >= prev.id
        : (run.started_at ?? '') >= (prev.started_at ?? '');
    if (newer) byName.set(run.name, run);
  }
  return [...byName.values()];
}

export function summarizeChecks(runs) {
  const latest = latestRuns(runs);
  const failed = latest.filter((r) => ['failure', 'timed_out', 'cancelled', 'action_required'].includes(r.conclusion)).map((r) => r.name);
  const pending = latest.filter((r) => r.status !== 'completed').map((r) => r.name);
  if (failed.length) return `RØD (${failed.join(', ')})`;
  if (pending.length) return `kjører (${pending.join(', ')})`;
  return latest.length ? 'grønn' : 'ingen sjekker';
}

export function hasAttribution(body) {
  return /generated (with|by)|claude-session|co-authored-by|claude\.ai\/code\/session/i.test(body || '');
}

function status(n) {
  const pr = one(`pulls/${n}`);
  const runs = one(`commits/${pr.head.sha}/check-runs?per_page=100`).check_runs;
  const reviews = api(`pulls/${n}/comments?per_page=100`);
  const issueNo = /(?:closes|fixes|resolves)\s+#(\d+)/i.exec(pr.body || '')?.[1];
  const issue = issueNo ? one(`issues/${issueNo}`) : null;
  const lines = [
    `#${n} ${pr.title} [${pr.merged ? 'merget' : pr.draft ? 'draft' : pr.state}]`,
    `  CI: ${summarizeChecks(runs)} · merge: ${pr.mergeable_state ?? 'ukjent'} · base: ${pr.base.ref}`,
    `  Review-kommentarer: ${reviews.length}${reviews.length ? ` (siste: ${reviews.at(-1).user.login})` : ''}`,
    `  AI-footer i tekst: ${hasAttribution(pr.body) ? 'JA – kjør npm run scrub:attribution' : 'nei'}`,
  ];
  if (issue) {
    const labels = issue.labels.map((l) => l.name);
    lines.push(`  Issue #${issueNo}: ${labels.length ? labels.join(', ') : 'MANGLER label'} · milepæl: ${issue.milestone?.title ?? 'MANGLER'}`);
  } else lines.push('  Issue: ingen «Closes #N» i teksten');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  const numbers = process.argv.slice(2).filter((a) => /^\d+$/.test(a));
  if (!numbers.length) {
    console.error('Usage: npm run pr:status -- <PR> [<PR> ...]');
    process.exit(2);
  }
  for (const n of numbers) console.log(status(n));
}
