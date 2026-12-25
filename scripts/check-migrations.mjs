// Fails when a pull request adds a migration that is not newer than the newest one
// on the base branch (the deploy would refuse it), or edits/deletes a merged one.
// Editing a merged migration is only allowed to remove data that must not be
// published, with independent review: label the PR `migration-edit`.
//   npm run check:migrations                    (base: origin/main)
//   BASE_REF=origin/main ALLOW_MIGRATION_EDITS=1 npm run check:migrations
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DIR = 'supabase/migrations';
const stamp = (name) => name.slice(0, 14);

/**
 * base/head: migration file names on the base branch and in this change.
 * changed: `git diff --name-status` entries ({ status, path }) under supabase/migrations.
 * Returns one message per problem.
 */
export function checkMigrations({ base, head, changed, allowEdits = false }) {
  const problems = [];
  for (const name of [...head, ...base]) {
    if (!/^\d{14}_\w+\.sql$/.test(name)) problems.push(`${name}: name must be <YYYYMMDDHHMMSS>_<service>_<what>.sql`);
  }
  const newest = base.map(stamp).sort().at(-1) ?? '';
  const baseSet = new Set(base);
  for (const name of head.filter((n) => !baseSet.has(n))) {
    if (stamp(name) <= newest) {
      problems.push(`${name}: timestamp must be newer than ${newest} (newest on the base branch); rename it`);
    }
  }
  if (!allowEdits) {
    for (const { status, path } of changed) {
      const name = path.split('/').at(-1);
      if (baseSet.has(name) && status !== 'A') {
        problems.push(`${name}: merged migrations must not be edited or deleted; add a new one (exception: label migration-edit, see AGENTS.md)`);
      }
    }
  }
  return [...new Set(problems)];
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const baseRef = process.env.BASE_REF || 'origin/main';
  const mergeBase = git(['merge-base', baseRef, 'HEAD']);
  const base = git(['ls-tree', '--name-only', `${baseRef}:${DIR}`]).split('\n').filter(Boolean);
  const head = readdirSync(DIR).filter((n) => n.endsWith('.sql'));
  const changed = git(['diff', '--name-status', '--no-renames', mergeBase, '--', DIR])
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [status, path] = line.split('\t');
      return { status: status[0], path };
    });
  const problems = checkMigrations({ base, head, changed, allowEdits: process.env.ALLOW_MIGRATION_EDITS === '1' });
  if (problems.length > 0) {
    console.error(`Migration problems (base ${baseRef}):\n${problems.map((p) => `- ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`migrations: ${head.length} files, order OK against ${baseRef}`);
}
