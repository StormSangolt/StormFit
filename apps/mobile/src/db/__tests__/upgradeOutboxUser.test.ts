import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';

import type { AppDb } from '@/db';
import * as schema from '@/db/schema';
import { pullOwnData, pushOutbox, readOutbox } from '@/modules/sync';
import { createFakeCloud } from '@/test/fakeCloud';
import { migrationsBefore } from '@/test/migrationsBefore';

const { rmSync } = jest.requireActual('node:fs') as {
  rmSync: (path: string, options: { recursive: boolean; force: boolean }) => void;
};

const ALICE = '00000000-0000-4000-8000-0000000000aa';
const BOB = '00000000-0000-4000-8000-0000000000bb';
const EXERCISE = 'f0000000-0000-4000-8000-000000000001';
const T = 1_797_000_000_000;
const ISO = new Date(T).toISOString();
const now = () => new Date(T);

describe('upgrading a queue from before it knew the user', () => {
  let before: string;
  let db: AppDb;
  let run: (sql: string) => void;
  let seq: number;

  beforeEach(async () => {
    const SQL = await initSqlJs();
    const sqlite = new SQL.Database();
    sqlite.run('PRAGMA foreign_keys = ON');
    db = drizzle(sqlite, { schema });
    before = migrationsBefore('0012_outbox_user');
    migrate(db as never, { migrationsFolder: before });
    run = (sql) => void sqlite.run(sql);
    seq = 0;
    run(`INSERT INTO exercises (id, name, type) VALUES ('${EXERCISE}', 'Squat', 'weight_reps')`);
  });

  afterEach(() => rmSync(before, { recursive: true, force: true }));

  const upgrade = () => migrate(db as never, { migrationsFolder: 'drizzle' });

  /** A finished workout with one exercise and one set, ids `<name>-w`, `<name>-e`, `<name>-s`. */
  function insertWorkout(name: string, userId: string) {
    run(`INSERT INTO workouts (id, user_id, started_at, ended_at, updated_at) VALUES ('${name}-w', '${userId}', ${T}, ${T}, ${T})`);
    run(`INSERT INTO workout_exercises (id, workout_id, exercise_id, position, updated_at) VALUES ('${name}-e', '${name}-w', '${EXERCISE}', 0, ${T})`);
    run(`INSERT INTO sets (id, workout_exercise_id, position, updated_at) VALUES ('${name}-s', '${name}-e', 0, ${T})`);
  }

  function queue(entity: string, entityId: string, op: 'upsert' | 'delete', payload: object = {}) {
    seq += 1;
    run(
      `INSERT INTO outbox (id, seq, entity, entity_id, op, payload, created_at) VALUES ('q${seq}', ${seq}, 'workouts.${entity}', '${entityId}', '${op}', '${JSON.stringify({ id: entityId, ...payload })}', ${T})`,
    );
  }

  const owners = () => Object.fromEntries(readOutbox(db).map((r) => [`${r.op} ${r.entityId}`, r.userId]));

  test('Given two users have unsent changes, when the app updates, then every upsert gets the user of its row', () => {
    for (const [name, user] of [['a', ALICE], ['b', BOB]] as const) {
      insertWorkout(name, user);
      run(`INSERT INTO routines (id, owner_id, name, created_at, updated_at) VALUES ('${name}-r', '${user}', 'Bein', ${T}, ${T})`);
      queue('routines', `${name}-r`, 'upsert', { owner_id: user });
      queue('routine_exercises', `${name}-re`, 'upsert', { routine_id: `${name}-r` });
      queue('workouts', `${name}-w`, 'upsert', { user_id: user });
      queue('workout_exercises', `${name}-e`, 'upsert', { workout_id: `${name}-w` });
      queue('sets', `${name}-s`, 'upsert', { workout_exercise_id: `${name}-e` });
      queue('body_measurements', `${name}-m`, 'upsert', { user_id: user });
      // A set logged and removed before sync: the upsert still waiting tells whose delete it is.
      queue('sets', `${name}-gone`, 'upsert', { workout_exercise_id: `${name}-e` });
      queue('sets', `${name}-gone`, 'delete');
    }

    upgrade();

    const rows = readOutbox(db);
    expect(rows).toHaveLength(16);
    expect(rows.map((r) => r.userId)).toEqual(rows.map((r) => (r.entityId.startsWith('a') ? ALICE : BOB)));
  });

  test('Given one user on the phone, when the app updates, then an unsent delete is theirs', () => {
    run(`INSERT INTO app_meta (key, value) VALUES ('pull_cursor:${ALICE}', '{}')`);
    queue('workouts', 'gone-w', 'delete');

    upgrade();

    expect(owners()).toEqual({ 'delete gone-w': ALICE });
  });

  test('Given two users and a delete that names no one, when both sync after the update, then it is sent as the user who had the row', async () => {
    const cloud = createFakeCloud({ tombstones: true, serverUpdatedAt: true, serverTime: now() });
    await cloud.remoteFor(ALICE).upsert('workouts.workouts', [
      { id: 'gone-w', user_id: ALICE, title: null, started_at: ISO, ended_at: ISO, notes: null, visibility: 'followers', routine_id: null, updated_at: ISO },
    ]);
    insertWorkout('b', BOB);
    const cursor = JSON.stringify({ at: new Date(T + 60_000).toISOString(), settled: true, seenAt: T });
    run(`INSERT INTO app_meta (key, value) VALUES ('pull_cursor:${ALICE}', '${cursor}'), ('pull_cursor:${BOB}', '${cursor}')`);
    queue('workouts', 'gone-w', 'delete');

    upgrade();
    expect(owners()).toEqual({ 'delete gone-w': null });

    await pushOutbox(db, cloud.remoteFor(BOB), now, BOB);
    await pullOwnData(db, cloud.remoteFor(BOB), BOB);
    expect(owners()).toEqual({ 'delete gone-w': null });

    await pushOutbox(db, cloud.remoteFor(ALICE), now, ALICE);
    const pulled = await pullOwnData(db, cloud.remoteFor(ALICE), ALICE);
    expect(pulled).toMatchObject({ ok: true, value: { claimed: 1, workouts: 0 } });
    await pushOutbox(db, cloud.remoteFor(ALICE), now, ALICE);

    expect(cloud.table('workouts.workouts').has('gone-w')).toBe(false);
    expect(readOutbox(db)).toEqual([]);
  });

  test('Given a payload that is not valid JSON, when the app updates, then the update still goes through', () => {
    run(`INSERT INTO outbox (id, seq, entity, entity_id, op, payload, created_at) VALUES ('bad', 1, 'workouts.sets', 's', 'upsert', '{', ${T})`);

    expect(upgrade).not.toThrow();
    expect(readOutbox(db)).toHaveLength(1);
  });
});
