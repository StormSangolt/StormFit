import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';

import type { AppDb } from '@/db';
import * as schema from '@/db/schema';
import { listRoutines, saveRoutine } from '@/modules/routines';
import { pushOutbox, readOutbox } from '@/modules/sync';
import { createFakeCloud } from '@/test/fakeCloud';
import { migrationsBefore } from '@/test/migrationsBefore';

const { rmSync } = jest.requireActual('node:fs') as {
  rmSync: (path: string, options: { recursive: boolean; force: boolean }) => void;
};

const USER = '00000000-0000-4000-8000-000000000001';
const EXERCISE = 'f0000000-0000-4000-8000-000000000001';
const ROUTINE = '00000000-0000-4000-8000-0000000000d1';
const ITEM = '00000000-0000-4000-8000-0000000000d2';
const T = 1_797_000_000_000;
const now = () => new Date(T + 60_000);

describe('75 upgrading a phone with routines from before template_day_id', () => {
  it('Given a routine with an unsent change, when the app updates, then it is kept without a mark, can be edited and both changes sync', async () => {
    const SQL = await initSqlJs();
    const sqlite = new SQL.Database();
    sqlite.run('PRAGMA foreign_keys = ON');
    const db: AppDb = drizzle(sqlite, { schema });
    const before = migrationsBefore('0014_flaky_the_leader');
    try {
      migrate(db as never, { migrationsFolder: before });
      const iso = new Date(T).toISOString();
      const payload = JSON.stringify({ id: ROUTINE, owner_id: USER, name: 'Push', is_template: false, created_at: iso, updated_at: iso });
      sqlite.run(`INSERT INTO exercises (id, name, type) VALUES ('${EXERCISE}', 'Squat', 'weight_reps')`);
      sqlite.run(`INSERT INTO routines (id, owner_id, name, created_at, updated_at) VALUES ('${ROUTINE}', '${USER}', 'Push', ${T}, ${T})`);
      sqlite.run(
        `INSERT INTO routine_exercises (id, routine_id, exercise_id, position, target_sets, updated_at) VALUES ('${ITEM}', '${ROUTINE}', '${EXERCISE}', 0, 3, ${T})`,
      );
      sqlite.run(
        `INSERT INTO outbox (id, user_id, seq, entity, entity_id, op, payload, created_at) VALUES ('q1', '${USER}', 1, 'workouts.routines', '${ROUTINE}', 'upsert', '${payload}', ${T})`,
      );

      migrate(db as never, { migrationsFolder: 'drizzle' });

      const [routine] = listRoutines(db, USER);
      expect(routine).toMatchObject({ id: ROUTINE, name: 'Push', templateDayId: null, exercises: [{ id: ITEM, targetSets: 3 }] });
      expect(readOutbox(db)).toHaveLength(1);

      const server = createFakeCloud();
      await pushOutbox(db, server.remote, now, USER);
      expect(server.table('workouts.routines').get(ROUTINE)).toMatchObject({ name: 'Push' });

      let n = 0;
      const deps = { db, now, newId: () => `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}` };
      expect(saveRoutine(deps, USER, { ...routine!, name: 'Press' }).ok).toBe(true);
      await pushOutbox(db, server.remote, now, USER);
      expect(readOutbox(db)).toEqual([]);
      expect(server.table('workouts.routines').get(ROUTINE)).toMatchObject({ name: 'Press', template_day_id: null });
    } finally {
      rmSync(before, { recursive: true, force: true });
    }
  });
});
