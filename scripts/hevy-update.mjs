// Updates the Hevy exercise list everywhere with one command:
// fetch (HEVY_API_KEY) -> server SQL (supabase/hevy-exercises.local.sql) ->
// optional load into a database -> gzip and upload to EAS (HEVY_EXERCISES_JSON).
//   HEVY_API_KEY=... npm run hevy:update -- [--local | --db <url>] [--skip-fetch] [--no-eas] [--dry-run]
// The database is only touched with --local (Docker) or --db <url>; never by default.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const LIST = join(ROOT, 'apps/mobile/assets/data/hevy-exercises.json');
const SQL = join(ROOT, 'supabase/hevy-exercises.local.sql');
const GZ = join(tmpdir(), 'hevy-exercises.json.gz');

/** Parses CLI flags; returns { ok: false, message } for bad input. */
export function parseArgs(argv) {
  const opts = { local: false, db: null, fetch: true, eas: true, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--local') opts.local = true;
    else if (arg === '--db') opts.db = argv[++i] ?? null;
    else if (arg === '--skip-fetch') opts.fetch = false;
    else if (arg === '--no-eas') opts.eas = false;
    else if (arg === '--dry-run') opts.dryRun = true;
    else return { ok: false, message: `Unknown option: ${arg}` };
  }
  if (argv.includes('--db') && !opts.db) return { ok: false, message: '--db needs a database URL' };
  if (opts.local && opts.db) return { ok: false, message: 'Use either --local or --db, not both' };
  return { ok: true, opts };
}

/** The steps to run, in order: { label, cmd, args, cwd?, stdinFile? } or { label, gzip: true }. */
export function planSteps(opts, env) {
  const steps = [];
  if (opts.fetch) {
    if (!env.HEVY_API_KEY) return { ok: false, message: 'Set HEVY_API_KEY, or pass --skip-fetch to use the local list' };
    steps.push({ label: 'Fetch Hevy list', cmd: 'node', args: ['scripts/fetch-hevy-exercises.mjs'] });
  }
  steps.push({ label: 'Write server SQL', cmd: 'node', args: ['scripts/exercise-library-migration.mjs'] });
  if (opts.local) {
    steps.push({
      label: 'Load into local database',
      cmd: 'docker',
      args: ['exec', '-i', 'supabase_db_stormfit', 'psql', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'],
      stdinFile: SQL,
    });
  } else if (opts.db) {
    steps.push({ label: 'Load into database', cmd: 'psql', args: [opts.db, '-q', '-v', 'ON_ERROR_STOP=1', '-f', SQL] });
  }
  if (opts.eas) {
    steps.push({ label: 'Gzip list for EAS (32 KiB limit)', gzip: true });
    steps.push({
      label: 'Upload HEVY_EXERCISES_JSON to EAS',
      cmd: 'npx',
      args: ['--yes', 'eas-cli@latest', 'env:create', '--name', 'HEVY_EXERCISES_JSON', '--type', 'file',
        '--visibility', 'secret', '--value', GZ, '--environment', 'preview', '--environment', 'production',
        '--non-interactive', '--force'],
      cwd: join(ROOT, 'apps/mobile'),
    });
  }
  return { ok: true, steps };
}

// The DB URL may hold a password: never print it.
const shown = (step) => [step.cmd, ...step.args.map((a) => (/^postgres(ql)?:\/\//.test(a) ? '<db-url>' : a))].join(' ');

function run(step) {
  if (step.gzip) {
    const gz = gzipSync(readFileSync(LIST), { level: 9 });
    writeFileSync(GZ, gz);
    return { ok: gz.length <= 32 * 1024, detail: `${gz.length} bytes` };
  }
  const input = step.stdinFile ? readFileSync(step.stdinFile) : undefined;
  const result = spawnSync(step.cmd, step.args, {
    cwd: step.cwd ?? ROOT,
    input,
    stdio: [input ? 'pipe' : 'inherit', 'pipe', 'pipe'],
    encoding: 'utf8',
  });
  const out = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim().split('\n').slice(-3).join('\n');
  return { ok: result.status === 0, detail: out };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const parsed = parseArgs(process.argv.slice(2));
  const plan = parsed.ok ? planSteps(parsed.opts, process.env) : parsed;
  if (!plan.ok) {
    console.error(plan.message);
    process.exit(1);
  }
  if (!parsed.opts.local && !parsed.opts.db) console.log('Database: skipped (pass --local or --db <url> to load it)');
  for (const step of plan.steps) {
    if (parsed.opts.dryRun) {
      console.log(`- ${step.label}${step.gzip ? '' : `: ${shown(step)}`}`);
      continue;
    }
    const result = run(step);
    console.log(`${result.ok ? '✓' : '✗'} ${step.label}${result.detail ? `\n  ${result.detail.replace(/\n/g, '\n  ')}` : ''}`);
    if (!result.ok) process.exit(1);
  }
}
