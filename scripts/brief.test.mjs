import test from 'node:test';
import assert from 'node:assert/strict';
import { namedFiles, renderIssueBrief, renderPrBrief, reviewAdvice, reviewReasons, tidy, touchedAreas } from './brief.mjs';

const file = (filename, extra = {}) => ({ filename, status: 'modified', additions: 1, deletions: 0, patch: '', ...extra });

test('tidy drops HTML comments and images and collapses blank lines', () => {
  assert.equal(tidy('a\r\n<!-- hidden -->\n\n\n\n![shot](x.png) b'), 'a\n\n[bilde] b');
  assert.equal(tidy(null), '');
});

test('namedFiles lists repo paths in backticks once, in order', () => {
  assert.deepEqual(namedFiles(['Edit `scripts/x.mjs` and `AGENTS.md`', 'again `scripts/x.mjs`, not `npm run x`', null]), [
    'scripts/x.mjs',
    'AGENTS.md',
  ]);
});

test('renderIssueBrief keeps the whole body and every comment, including «Ikke gjør»', () => {
  const text = renderIssueBrief(
    {
      number: 7,
      title: 'Do a thing',
      state: 'open',
      labels: [{ name: 'idé' }],
      milestone: { title: 'Fase 2' },
      body: '## Akseptkriterier\n- Works in `apps/mobile/src/lib/log.ts`.',
    },
    [{ user: { login: 'storm' }, created_at: '2026-12-20T10:00:00Z', body: '## Ikke gjør\n- Do not touch sync.' }],
  );
  assert.equal(
    text,
    [
      '#7 Do a thing [open]',
      'labels: idé · milepæl: Fase 2',
      '',
      '## Akseptkriterier\n- Works in `apps/mobile/src/lib/log.ts`.',
      '',
      '--- kommentar storm 2026-12-20',
      '## Ikke gjør\n- Do not touch sync.',
      '',
      'Filer nevnt: apps/mobile/src/lib/log.ts',
    ].join('\n'),
  );
});

test('reviewReasons flags sync, auth, db, migrations and services paths', () => {
  const paths = [
    'apps/mobile/src/modules/sync/push.ts',
    'apps/mobile/src/modules/auth/actions.ts',
    'apps/mobile/src/db/schema.ts',
    'apps/mobile/drizzle/0001_x.sql',
    'supabase/migrations/20261220000100_workouts_x.sql',
    'services/contracts/src/events.ts',
    'apps/mobile/src/modules/routines/routineStorage.ts',
    'apps/mobile/src/modules/workout/writes.ts',
  ];
  assert.deepEqual(reviewReasons(paths.map((p) => file(p))), paths);
});

test('reviewReasons flags a changed outbox call in any source file, but not in tests', () => {
  const patch = '@@ -1 +1 @@\n-  x();\n+  writeAndQueue(tx, deps, "sets", row);';
  assert.deepEqual(
    reviewReasons([
      file('apps/mobile/src/modules/workout/sets.ts', { patch }),
      file('apps/mobile/src/modules/workout/__tests__/sets.test.ts', { patch }),
      file('apps/mobile/src/modules/workout/SetRow.tsx', { patch: '@@\n writeAndQueue(a);\n+const x = 1;' }),
    ]),
    ['apps/mobile/src/modules/workout/sets.ts (skriver til outbox)'],
  );
});

test('reviewAdvice: none for docs or tests, one Claude check for UI, independent for sync', () => {
  assert.match(reviewAdvice([file('docs/PLAN.md')]), /^ingen \(docs-only/);
  assert.match(reviewAdvice([file('apps/mobile/src/lib/__tests__/log.test.ts')]), /^ingen \(test-only/);
  assert.match(reviewAdvice([file('apps/mobile/src/modules/stats/StatsScreen.tsx')]), /^én Claude-sjekk/);
  assert.equal(
    reviewAdvice([file('apps/mobile/src/modules/sync/pull.ts'), file('docs/ARCHITECTURE.md')]),
    'uavhengig (stormfit-review) – apps/mobile/src/modules/sync/pull.ts',
  );
});

test('touchedAreas names mobile modules and folders and top-level areas', () => {
  assert.deepEqual(
    touchedAreas([
      'apps/mobile/src/modules/workout/SetRow.tsx',
      'apps/mobile/src/lib/log.ts',
      'apps/mobile/app.json',
      'supabase/migrations/x.sql',
      'docs/PLAN.md',
      'AGENTS.md',
    ]),
    ['docs', 'mobile', 'mobile:lib', 'mobile:workout', 'supabase'],
  );
});

test('renderPrBrief shows issue, CI, size, areas, review and one line per file', () => {
  const text = renderPrBrief(
    { number: 9, title: 'Fix push', merged: false, draft: false, state: 'open', body: 'Closes #8' },
    [
      file('apps/mobile/src/modules/sync/push.ts', { additions: 10, deletions: 2 }),
      file('apps/mobile/src/modules/sync/__tests__/push.test.ts', { status: 'added', additions: 30 }),
    ],
    [{ name: 'CI OK', status: 'completed', conclusion: 'success' }],
  );
  assert.equal(
    text,
    [
      '#9 Fix push [open]',
      'issue: #8 · CI: grønn · +40 −2 i 2 filer',
      'områder: mobile:sync',
      'review: uavhengig (stormfit-review) – apps/mobile/src/modules/sync/push.ts',
      '',
      'M apps/mobile/src/modules/sync/push.ts +10 −2',
      'A apps/mobile/src/modules/sync/__tests__/push.test.ts +30 −0',
    ].join('\n'),
  );
});

test('renderPrBrief says when the body has no «Closes #N»', () => {
  const text = renderPrBrief({ number: 1, title: 't', merged: false, draft: true, state: 'open', body: '' }, [], []);
  assert.match(text, /^#1 t \[draft\]\nissue: MANGLER «Closes #N» · CI: ingen sjekker · \+0 −0 i 0 filer/);
});
