// Checks whether a pull request may be merged automatically under the rules in CLAUDE.md:
// docs-only, or pure test-only (no app source/config changes, no removed tests without
// replacement, no new skipped/only tests), with the needed CI checks green.
//   npm run pr:guard -- <PR>
// Uses the REST API like pr-status.
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

/** App jobs in .github/workflows/ci.yml that a test-only PR must have passed. */
const APP_JOBS = ['Typecheck, lint, i18n', 'Tests (1/2)', 'Tests (2/2)'];

const REPO = process.env.GH_REPO || 'StormSangolt/StormFit';

const DOC_FILES = new Set(['LICENSE', 'NOTICE']);
const TEST_FILE = /\.(?:test|spec)\.(?:[cm]?[jt]sx?)$/;
const TEST_DECL = /^(?:test|it)(?:\.[\w$]+)*\s*\(/;
const SKIP_ONLY = /(?:^|[^\w])(?:test|it|describe)\.(?:skip|only|todo)\s*\(|\b(?:xit|xdescribe|fit|fdescribe)\s*\(/;

export function isDocsPath(path) {
  return path.endsWith('.md') || DOC_FILES.has(path);
}

export function isTestPath(path) {
  if (path.endsWith('.snap')) return false;
  if (/(^|\/)__tests__\//.test(path)) return true;
  if (path.startsWith('supabase/tests/')) return true;
  return TEST_FILE.test(path);
}

/** `docs`, `tests` or `code` (code when the paths are mixed or empty). */
export function classifyPaths(paths) {
  if (paths.length === 0) return 'code';
  if (paths.every(isDocsPath)) return 'docs';
  if (paths.every(isTestPath)) return 'tests';
  return 'code';
}

/** Problems in the diff of a test-only PR: removed tests, added skip/only, or no diff to inspect. */
export function diffGuardProblems(files) {
  const problems = [];
  let removedTests = 0;
  let addedTests = 0;
  for (const file of files) {
    if (file.patch === undefined || file.patch === null) {
      problems.push(`no diff to inspect for ${file.filename}`);
      continue;
    }
    for (const line of file.patch.split('\n')) {
      if (line.startsWith('--- a/') || line.startsWith('+++ b/')) continue;
      const removed = line.startsWith('-');
      const added = line.startsWith('+');
      if (!removed && !added) continue;
      const body = line.slice(1).trimStart();
      if (TEST_DECL.test(body)) {
        if (removed) removedTests++;
        else addedTests++;
      }
      if (added && SKIP_ONLY.test(body)) {
        problems.push(`adds a skipped/only test in ${file.filename}: ${body.slice(0, 80)}`);
      }
    }
  }
  if (removedTests > addedTests) problems.push(`removes ${removedTests - addedTests} test(s) without replacement`);
  return problems;
}

function latestRun(runs, name) {
  const matching = runs.filter((r) => r.name === name);
  if (matching.length === 0) return null;
  return matching.reduce((best, run) => {
    if (typeof run.id === 'number' && typeof best.id === 'number') return run.id >= best.id ? run : best;
    return (run.started_at ?? '') >= (best.started_at ?? '') ? run : best;
  });
}

const passed = (run) => run?.status === 'completed' && run?.conclusion === 'success';

export function checkProblems(kind, paths, runs) {
  if (kind === 'code') return [];
  const problems = [];
  if (!passed(latestRun(runs, 'CI OK'))) problems.push('CI OK has not passed');
  if (kind === 'docs') {
    if (paths.some((p) => p.endsWith('.md')) && !passed(latestRun(runs, 'Docs check'))) {
      problems.push('Docs check has not passed');
    }
  } else if (kind === 'tests') {
    for (const job of APP_JOBS) {
      if (!passed(latestRun(runs, job))) problems.push(`${job} has not passed`);
    }
  }
  return problems;
}

/** Pure decision for one PR; the CLI below loads paths, file patches, checks and draft state. */
export function evaluatePrGuard({ paths, files = [], checkRuns = [], draft = false }) {
  const kind = classifyPaths(paths);
  const problems = [];
  if (draft) problems.push('PR is a draft');
  if (kind === 'code') {
    problems.push('needs explicit approval');
  } else {
    if (kind === 'tests') problems.push(...diffGuardProblems(files));
    problems.push(...checkProblems(kind, paths, checkRuns));
  }
  return { kind, ok: problems.length === 0, problems };
}

export function loadPr(number) {
  const gh = (args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  const pr = JSON.parse(gh(['api', `repos/${REPO}/pulls/${number}`]));
  const pages = JSON.parse(gh(['api', `repos/${REPO}/pulls/${number}/files?per_page=100`, '--paginate', '--slurp']));
  const files = pages.flat();
  const runs = JSON.parse(gh(['api', `repos/${REPO}/commits/${pr.head.sha}/check-runs?per_page=100`])).check_runs;
  return { pr, files, runs };
}

if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  const numbers = process.argv.slice(2).filter((a) => /^\d+$/.test(a));
  if (numbers.length !== 1) {
    console.error('Usage: npm run pr:guard -- <PR>');
    process.exit(2);
  }
  const { pr, files, runs } = loadPr(numbers[0]);
  const result = evaluatePrGuard({
    paths: files.map((f) => f.filename),
    files,
    checkRuns: runs,
    draft: pr.draft,
  });
  const label = result.kind === 'docs' ? 'docs-only' : result.kind === 'tests' ? 'test-only' : 'code PR';
  if (result.ok) console.log(`PR ${numbers[0]}: ${label} – auto-merge ok`);
  else if (result.kind === 'code') console.log(`PR ${numbers[0]}: code PR – trenger godkjenning`);
  else console.log(`PR ${numbers[0]}: ${label} – ikke auto-merge: ${result.problems.join('; ')}`);
  process.exit(result.ok ? 0 : 1);
}
