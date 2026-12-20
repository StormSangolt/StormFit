import assert from 'node:assert/strict';
import test from 'node:test';

import { parseArgs, planSteps } from './hevy-update.mjs';

const labels = (plan) => plan.steps.map((s) => s.label);

test('Given no flags and an API key, when planning, then it fetches, writes SQL and uploads to EAS but never touches a database', () => {
  const { opts } = parseArgs([]);
  const plan = planSteps(opts, { HEVY_API_KEY: 'k' });
  assert.deepEqual(labels(plan), ['Fetch Hevy list', 'Write server SQL', 'Gzip list for EAS (32 KiB limit)', 'Upload HEVY_EXERCISES_JSON to EAS']);
});

test('Given --local or --db, when planning, then the SQL is loaded into that database', () => {
  const local = planSteps(parseArgs(['--local', '--skip-fetch', '--no-eas']).opts, {});
  assert.deepEqual(labels(local), ['Write server SQL', 'Load into local database']);
  const db = planSteps(parseArgs(['--db', 'postgresql://u:p@h/db', '--skip-fetch', '--no-eas']).opts, {});
  assert.equal(db.steps[1].cmd, 'psql');
  assert.equal(db.steps[1].args[0], 'postgresql://u:p@h/db');
});

test('Given a fetch without HEVY_API_KEY, when planning, then it stops with a message', () => {
  assert.equal(planSteps(parseArgs([]).opts, {}).ok, false);
});

test('Given bad flags, when parsing, then it reports them', () => {
  assert.equal(parseArgs(['--db']).ok, false);
  assert.equal(parseArgs(['--local', '--db', 'x']).ok, false);
  assert.equal(parseArgs(['--nope']).ok, false);
});
