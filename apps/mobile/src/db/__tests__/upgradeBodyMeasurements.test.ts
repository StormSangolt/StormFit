import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';

import * as schema from '@/db/schema';
import { migrationsBefore } from '@/test/migrationsBefore';

// The app tsconfig has no Node types; type only what this test uses (as in lib/__tests__/result.test.ts).
const { rmSync } = jest.requireActual('node:fs') as {
  rmSync: (path: string, options: { recursive: boolean; force: boolean }) => void;
};

const USER = '00000000-0000-4000-8000-000000000001';
const EXERCISE = 'f0000000-0000-4000-8000-000000000001';
const WORKOUT = '00000000-0000-4000-8000-0000000000a1';
const ITEM = '00000000-0000-4000-8000-0000000000b1';
const SET = '00000000-0000-4000-8000-0000000000c1';
const ROUTINE = '00000000-0000-4000-8000-0000000000d1';
const OUTBOX = '00000000-0000-4000-8000-0000000000e1';
const T = 1_797_000_000_000;

describe('upgrading the local database to body_measurements (#136)', () => {
  it('Given a phone on the previous version with a logged workout, a routine and unsynced changes, when the app updates, then all of it is kept and body_measurements exists', async () => {
    const SQL = await initSqlJs();
    const sqlite = new SQL.Database();
    sqlite.run('PRAGMA foreign_keys = ON');
    const db = drizzle(sqlite, { schema });
    const before = migrationsBefore('0011_oval_tyrannus');

    try {
      // Old app version: migrations up to 0010, then the user logs data.
      migrate(db, { migrationsFolder: before });
      expect(sqlite.exec("SELECT name FROM sqlite_master WHERE name = 'body_measurements'")).toEqual([]);
      sqlite.run(`INSERT INTO exercises (id, name, type) VALUES ('${EXERCISE}', 'Squat', 'weight_reps')`);
      sqlite.run(
        `INSERT INTO workouts (id, user_id, started_at, ended_at, updated_at) VALUES ('${WORKOUT}', '${USER}', ${T}, ${T + 3_600_000}, ${T})`,
      );
      sqlite.run(
        `INSERT INTO workout_exercises (id, workout_id, exercise_id, position, updated_at) VALUES ('${ITEM}', '${WORKOUT}', '${EXERCISE}', 0, ${T})`,
      );
      sqlite.run(
        `INSERT INTO sets (id, workout_exercise_id, position, weight_kg, reps, completed_at, updated_at) VALUES ('${SET}', '${ITEM}', 0, 100, 5, ${T}, ${T})`,
      );
      sqlite.run(`INSERT INTO routines (id, owner_id, name, created_at, updated_at) VALUES ('${ROUTINE}', '${USER}', 'Bein', ${T}, ${T})`);
      sqlite.run(
        `INSERT INTO outbox (id, entity, entity_id, op, payload, created_at) VALUES ('${OUTBOX}', 'workouts.sets', '${SET}', 'upsert', '{"id":"${SET}"}', ${T})`,
      );
      const outboxColumns = 'id, seq, entity, entity_id, op, payload, created_at, attempts, last_error, next_retry_at';
      const snapshot = () =>
        [['workouts'], ['workout_exercises'], ['sets'], ['routines', 'id, owner_id, name, created_at, updated_at'], ['outbox', outboxColumns]].map(
          ([table, columns = '*']) => sqlite.exec(`SELECT ${columns} FROM ${table} ORDER BY id`)[0]?.values ?? [],
        );
      const beforeUpgrade = snapshot();

      // New app version: the real migrations folder, so 0011 and later run.
      migrate(db, { migrationsFolder: 'drizzle' });

      expect(snapshot()).toEqual(beforeUpgrade);
      expect(sqlite.exec('SELECT count(*) FROM body_measurements')[0]!.values).toEqual([[0]]);
      db.insert(schema.bodyMeasurements)
        .values({ id: '00000000-0000-4000-8000-0000000000f1', userId: USER, measuredAt: new Date(T), weightKg: 82.5, updatedAt: new Date(T) })
        .run();
      expect(db.select().from(schema.bodyMeasurements).all()).toHaveLength(1);
    } finally {
      rmSync(before, { recursive: true, force: true });
    }
  });
});
