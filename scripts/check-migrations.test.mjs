import assert from 'node:assert/strict';
import test from 'node:test';

import { checkMigrations } from './check-migrations.mjs';

const BASE = ['20261217000100_workouts_completed_event.sql', '20261220000100_workouts_body_measurements.sql'];

test('Given a new migration newer than the newest on main, when checking, then it passes', () => {
  const head = [...BASE, '20261221000100_social_follows.sql'];
  assert.deepEqual(checkMigrations({ base: BASE, head, changed: [{ status: 'A', path: `supabase/migrations/${head[2]}` }] }), []);
});

test('Given a new migration older than or equal to the newest on main, when checking, then it says which timestamp to beat', () => {
  const head = [...BASE, '20261214000100_workouts_old.sql', '20261220000100_workouts_same.sql'];
  const problems = checkMigrations({ base: BASE, head, changed: [] });
  assert.equal(problems.length, 2);
  assert.match(problems[0], /^20261214000100_workouts_old\.sql: timestamp must be newer than 20261220000100/);
});

test('Given an edited or deleted merged migration, when checking, then it fails unless edits are allowed', () => {
  const changed = [
    { status: 'M', path: `supabase/migrations/${BASE[0]}` },
    { status: 'D', path: `supabase/migrations/${BASE[1]}` },
  ];
  assert.equal(checkMigrations({ base: BASE, head: [BASE[0]], changed }).length, 2);
  assert.deepEqual(checkMigrations({ base: BASE, head: [BASE[0]], changed, allowEdits: true }), []);
});

test('Given a badly named migration, when checking, then it is reported', () => {
  const problems = checkMigrations({ base: BASE, head: [...BASE, 'add_table.sql'], changed: [] });
  assert.match(problems[0], /^add_table\.sql: name must be/);
});
