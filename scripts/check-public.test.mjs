import assert from 'node:assert/strict';
import test from 'node:test';

import { findPublicLeaks, MAX_EXERCISE_ROWS } from './check-public.mjs';

const jsonRows = (n) =>
  `[\n${Array.from({ length: n }, (_, i) => `{ "id": "e${i}", "primary_muscle_group": "chest" }`).join(',\n')}\n]`;

test('Given a committed Hevy list, local SQL dump, env file or key file, when checking, then each is reported', () => {
  const problems = findPublicLeaks([
    { path: 'apps/mobile/assets/data/hevy-exercises.json', content: '[]' },
    { path: 'supabase/hevy-exercises.local.sql' },
    { path: 'apps/mobile/.env.local' },
    { path: '.env' },
    { path: 'android/app/release.keystore' },
  ]);
  assert.equal(problems.length, 5);
  assert.match(problems[0], /^apps\/mobile\/assets\/data\/hevy-exercises\.json: Hevy exercise list/);
});

test('Given .env.example and ordinary files, when checking, then nothing is reported', () => {
  assert.deepEqual(
    findPublicLeaks([
      { path: 'apps/mobile/.env.example', content: 'EXPO_PUBLIC_SUPABASE_URL=' },
      { path: 'apps/mobile/assets/data/starter-exercises.json', content: jsonRows(18) },
      { path: 'apps/mobile/assets/exercises/01A35BF9.webp' },
    ]),
    [],
  );
});

test('Given a file with more exercise rows than the limit, when checking, then it is reported as a catalog', () => {
  const sql = Array.from({ length: MAX_EXERCISE_ROWS + 1 }, (_, i) => `  ('id${i}', array['chest']::text[]),`).join('\n');
  const problems = findPublicLeaks([
    { path: 'data/catalog.json', content: jsonRows(MAX_EXERCISE_ROWS + 1) },
    { path: 'supabase/migrations/20990101000000_workouts_exercises.sql', content: sql },
    { path: 'data/ok.json', content: jsonRows(MAX_EXERCISE_ROWS) },
  ]);
  assert.deepEqual(
    problems.map((p) => p.split(':')[0]),
    ['data/catalog.json', 'supabase/migrations/20990101000000_workouts_exercises.sql'],
  );
});
