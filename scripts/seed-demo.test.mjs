import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import initSqlJs from 'sql.js';

import { DEMO_USER_ID, seedDemoFile } from './seed-demo.mjs';

const OTHER_USER = '00000000-0000-4000-8000-000000000099';
const OTHER_ROUTINE_ID = '00000000-0000-4000-9900-000000000001';
const OTHER_WORKOUT_ID = '00000000-0000-4000-9900-000000000002';
const BENCH_ID = 'fee12acb-75aa-5991-ad21-fc490ba2b131';

async function openDb(path) {
  const SQL = await initSqlJs();
  return new SQL.Database(readFileSync(path));
}

function query(db, sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

test('Given a fresh database, when the demo seed runs twice, then the demo profile is stable and other profiles are untouched', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'seed-demo-'));
  const dbPath = join(dir, 'demo.sqlite');
  try {
    const first = await seedDemoFile(dbPath);
    assert.deepEqual(first, {
      userId: DEMO_USER_ID,
      routinesCount: 2,
      finishedWorkoutsCount: 4,
      activeWorkoutsCount: 1,
    });

    // Another user's data exists before the second run and must not be touched.
    const db1 = await openDb(dbPath);
    db1.run(
      "INSERT INTO routines (id, owner_id, name, created_at, updated_at) VALUES (?, ?, 'Real User Routine', 0, 0);",
      [OTHER_ROUTINE_ID, OTHER_USER],
    );
    db1.run(
      `INSERT INTO workouts (id, user_id, title, started_at, ended_at, visibility, updated_at)
       VALUES (?, ?, 'Real User Workout', 0, 0, 'followers', 0);`,
      [OTHER_WORKOUT_ID, OTHER_USER],
    );
    writeFileSync(dbPath, Buffer.from(db1.export()));
    db1.close();

    const second = await seedDemoFile(dbPath);
    assert.deepEqual(second, first);

    const db = await openDb(dbPath);
    const count = (sql, params = []) => Number(query(db, sql, params)[0]?.n ?? 0);
    assert.equal(count('SELECT count(*) AS n FROM routines WHERE owner_id = ?;', [DEMO_USER_ID]), 2);
    assert.equal(
      count('SELECT count(*) AS n FROM workouts WHERE user_id = ? AND ended_at IS NOT NULL;', [DEMO_USER_ID]),
      first.finishedWorkoutsCount,
    );
    assert.equal(count('SELECT count(*) AS n FROM workouts WHERE user_id = ? AND ended_at IS NULL;', [DEMO_USER_ID]), 1);
    assert.deepEqual(
      query(db, 'SELECT id FROM routines WHERE owner_id = ?;', [OTHER_USER]).map((r) => r.id),
      [OTHER_ROUTINE_ID],
    );
    assert.deepEqual(
      query(db, 'SELECT id FROM workouts WHERE user_id = ?;', [OTHER_USER]).map((r) => r.id),
      [OTHER_WORKOUT_ID],
    );
    const routineTargets = query(db, 'SELECT target_reps_min, target_reps_max FROM routine_exercises;');
    assert.ok(routineTargets.every((row) => row.target_reps_min === null && row.target_reps_max === null));
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Given a seeded demo profile, when reading the previous sets for Bench Press, then the latest finished session sets are available', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'seed-demo-'));
  const dbPath = join(dir, 'demo.sqlite');
  try {
    await seedDemoFile(dbPath);
    const db = await openDb(dbPath);
    const sets = query(
      db,
      `SELECT s.weight_kg AS weight_kg, s.reps AS reps
       FROM sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id
       WHERE we.exercise_id = ?
         AND we.workout_id = (
         SELECT we2.workout_id
         FROM workout_exercises we2
         JOIN workouts w2 ON w2.id = we2.workout_id
         WHERE w2.user_id = ? AND w2.ended_at IS NOT NULL AND we2.exercise_id = ?
         ORDER BY w2.started_at DESC
         LIMIT 1
       )
       ORDER BY s.position;`,
      [BENCH_ID, DEMO_USER_ID, BENCH_ID],
    );
    assert.equal(sets.length, 3);
    assert.deepEqual([Number(sets[0].weight_kg), Number(sets[0].reps)], [82.5, 8]);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
