import test from 'node:test';
import assert from 'node:assert/strict';
import { checkProblems, classifyPaths, diffGuardProblems, evaluatePrGuard, isDocsPath, isTestPath } from './pr-guard.mjs';

const run = (name, status = 'completed', conclusion = 'success') => ({
  name,
  status,
  conclusion,
  started_at: '2026-12-14T16:00:00Z',
});

test('classifyPaths recognizes docs-only, test-only and code PRs', () => {
  assert.equal(classifyPaths(['README.md', 'docs/PLAN.md', 'NOTICE']), 'docs');
  assert.equal(
    classifyPaths([
      'apps/mobile/src/modules/sync/__tests__/flowSmoke.test.ts',
      'scripts/arch-docs.test.mjs',
      'supabase/tests/rls_test.sql',
    ]),
    'tests',
  );
  assert.equal(classifyPaths(['README.md', 'apps/mobile/src/app/index.tsx']), 'code');
  assert.equal(classifyPaths([]), 'code');
});

test('isTestPath allows test files and rejects helpers, config and snapshots', () => {
  assert.equal(isTestPath('apps/mobile/src/modules/workout/__tests__/sets.ts'), true);
  assert.equal(isTestPath('apps/mobile/src/lib/foo.test.ts'), true);
  assert.equal(isTestPath('supabase/tests/sync_test.sql'), true);
  assert.equal(isTestPath('apps/mobile/src/test/createTestDb.ts'), false);
  assert.equal(isTestPath('apps/mobile/src/__tests__/__snapshots__/a.tsx.snap'), false);
  assert.equal(isTestPath('package.json'), false);
  assert.equal(isTestPath('.github/workflows/ci.yml'), false);
  assert.equal(isDocsPath('docs/ARCHITECTURE.md'), true);
  assert.equal(isDocsPath('LICENSE'), true);
  assert.equal(isDocsPath('apps/mobile/eas.json'), false);
});

test('diffGuardProblems allows edits and replacing a test with another', () => {
  const files = [
    {
      filename: 'a.test.ts',
      patch: ["@@ -1,2 +1,2 @@", "-  test('old', () => {", "+  test('new', () => {", '   expect(1).toBe(1);', ' });'].join('\n'),
    },
  ];
  assert.deepEqual(diffGuardProblems(files), []);
});

test('diffGuardProblems refuses removing a test without replacement', () => {
  const files = [{ filename: 'a.test.ts', patch: ["@@ -1,2 +1,1 @@", "-  test('old', () => {});", '+  const x = 1;'].join('\n') }];
  assert.deepEqual(diffGuardProblems(files), ['removes 1 test(s) without replacement']);
});

test('diffGuardProblems refuses added skip or only tests', () => {
  const skip = [{ filename: 'a.test.ts', patch: ["+  it.skip('x', () => {});"].join('\n') }];
  assert.match(diffGuardProblems(skip)[0], /adds a skipped\/only test/);
  const only = [{ filename: 'b.test.ts', patch: ["+  test.only('y', () => {});"].join('\n') }];
  assert.match(diffGuardProblems(only)[0], /adds a skipped\/only test/);
  const xit = [{ filename: 'c.test.ts', patch: ["+  xit('z', () => {});"].join('\n') }];
  assert.match(diffGuardProblems(xit)[0], /adds a skipped\/only test/);
});

test('diffGuardProblems refuses a file without a diff to inspect', () => {
  assert.match(diffGuardProblems([{ filename: 'big.test.ts' }])[0], /no diff to inspect/);
});

test('checkProblems needs CI OK and Docs check for docs changes', () => {
  assert.deepEqual(checkProblems('docs', ['README.md'], [run('CI OK'), run('Docs check')]), []);
  assert.deepEqual(checkProblems('docs', ['README.md'], [run('CI OK')]), ['Docs check has not passed']);
  assert.deepEqual(checkProblems('docs', ['README.md'], [run('CI OK', 'completed', 'failure'), run('Docs check')]), [
    'CI OK has not passed',
  ]);
  assert.deepEqual(checkProblems('docs', ['NOTICE'], [run('CI OK')]), []);
});

test('checkProblems uses the newest check run when a name appears more than once', () => {
  const runs = [
    { ...run('CI OK'), id: 1 },
    { ...run('CI OK'), id: 2, conclusion: 'failure' },
    run('Docs check'),
  ];
  assert.deepEqual(checkProblems('docs', ['README.md'], runs), ['CI OK has not passed']);
  const rerun = [
    { ...run('CI OK'), id: 1, conclusion: 'failure' },
    { ...run('CI OK'), id: 2 },
    run('Docs check'),
  ];
  assert.deepEqual(checkProblems('docs', ['README.md'], rerun), []);
});

const APP_JOBS = ['Typecheck, lint, i18n', 'Tests (1/2)', 'Tests (2/2)'];

test('checkProblems needs CI OK and every app job for test-only changes', () => {
  const app = APP_JOBS.map((name) => run(name));
  assert.deepEqual(checkProblems('tests', ['a.test.ts'], [run('CI OK'), ...app]), []);
  assert.deepEqual(checkProblems('tests', ['a.test.ts'], [run('CI OK'), ...app.slice(0, 2)]), ['Tests (2/2) has not passed']);
  assert.deepEqual(checkProblems('tests', ['a.test.ts'], [run('CI OK', 'in_progress', null), ...app]), ['CI OK has not passed']);
});

test('evaluatePrGuard accepts safe docs and test PRs only', () => {
  const docs = evaluatePrGuard({
    paths: ['README.md'],
    checkRuns: [run('CI OK'), run('Docs check')],
  });
  assert.deepEqual(docs, { kind: 'docs', ok: true, problems: [] });

  const tests = evaluatePrGuard({
    paths: ['a.test.ts'],
    files: [{ filename: 'a.test.ts', patch: "+  test('x', () => {});" }],
    checkRuns: [run('CI OK'), ...APP_JOBS.map((name) => run(name))],
  });
  assert.deepEqual(tests, { kind: 'tests', ok: true, problems: [] });

  const code = evaluatePrGuard({ paths: ['apps/mobile/src/app/index.tsx'], checkRuns: [run('CI OK')] });
  assert.equal(code.ok, false);
  assert.deepEqual(code.problems, ['needs explicit approval']);

  const draft = evaluatePrGuard({ paths: ['README.md'], checkRuns: [run('CI OK'), run('Docs check')], draft: true });
  assert.equal(draft.ok, false);
  assert.match(draft.problems[0], /draft/);
});
