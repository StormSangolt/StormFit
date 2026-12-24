import { eq } from 'drizzle-orm';


import type { AppDb } from '@/db';
import { appMeta, bodyMeasurements, exerciseRest, exercises, outbox, routineExercises, routines, sets, workoutExercises, workouts } from '@/db/schema';
import { clearLocalUser } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';

const ME = '00000000-0000-4000-8000-0000000000aa';
const OTHER = '00000000-0000-4000-8000-0000000000bb';
const T0 = new Date('2026-12-10T17:00:00.000Z');
const SHARED = 'shared-exercise';
const TABLES = { workouts, workoutExercises, sets, routines, routineExercises, bodyMeasurements, exerciseRest, exercises, outbox, appMeta };

/** One of everything a user can have on the phone. */
function seedUser(db: AppDb, userId: string, p: string): void {
  const at = { updatedAt: T0 };
  db.insert(exercises).values({ id: `${p}-own`, name: 'Belt Squat', type: 'weight_reps', isCustom: true, ownerId: userId, ...at }).run();
  db.insert(routines).values({ id: `${p}-r`, ownerId: userId, name: 'Legs', createdAt: T0, ...at }).run();
  db.insert(routineExercises).values({ id: `${p}-re`, routineId: `${p}-r`, exerciseId: `${p}-own`, position: 0, targetSets: 3, ...at }).run();
  db.insert(workouts).values({ id: `${p}-w`, userId, startedAt: T0, endedAt: T0, ...at }).run();
  db.insert(workoutExercises).values({ id: `${p}-we`, workoutId: `${p}-w`, exerciseId: `${p}-own`, position: 0, ...at }).run();
  db.insert(sets).values({ id: `${p}-s`, workoutExerciseId: `${p}-we`, position: 0, ...at }).run();
  db.insert(bodyMeasurements).values({ id: `${p}-bm`, userId, measuredAt: T0, weightKg: 80, ...at }).run();
  db.insert(exerciseRest).values({ userId, exerciseId: `${p}-own`, restSec: 90, ...at }).run();
  const seq = p === 'me' ? 0 : 10;
  db.insert(outbox)
    .values([
      { id: `${p}-o1`, userId, seq: seq + 1, entity: 'workouts.workouts', entityId: `${p}-w`, op: 'upsert', payload: '{}' },
      { id: `${p}-o2`, userId, seq: seq + 2, entity: 'workouts.workouts', entityId: `${p}-gone`, op: 'delete', payload: '{}' },
      { id: `${p}-o3`, userId: null, seq: seq + 3, entity: 'workouts.sets', entityId: `${p}-s`, op: 'upsert', payload: '{}' },
    ])
    .run();
  db.insert(appMeta).values([{ key: `pull_cursor:${userId}`, value: '{}' }, { key: `weight_suggestion:${p}-we`, value: SHARED }]).run();
}

const snapshot = (db: AppDb) => Object.fromEntries(Object.entries(TABLES).map(([name, t]) => [name, db.select().from(t).all()]));

describe('#28 clearing a deleted account from the phone', () => {
  let db: AppDb;
  beforeEach(async () => {
    db = await createTestDb();
    db.insert(exercises).values({ id: SHARED, name: 'Bench', type: 'weight_reps' }).run();
  });

  test('Given two users on the phone, when one is cleared, then exactly the other user\'s data and the library are left', () => {
    seedUser(db, OTHER, 'other');
    db.insert(appMeta).values({ key: 'pending_completed_publishes', value: '["other-w"]' }).run();
    const onlyOther = snapshot(db);
    seedUser(db, ME, 'me');
    db.update(appMeta).set({ value: '["other-w","me-w"]' }).where(eq(appMeta.key, 'pending_completed_publishes')).run();

    expect(clearLocalUser(db, ME).ok).toBe(true);
    expect(snapshot(db)).toEqual(onlyOther);

    expect(clearLocalUser(db, ME).ok).toBe(true);
    expect(snapshot(db)).toEqual(onlyOther);
  });

  test('Given another user has logged my exercise, when I am cleared, then their workout keeps it without my id', () => {
    seedUser(db, OTHER, 'other');
    seedUser(db, ME, 'me');
    db.update(workoutExercises).set({ exerciseId: 'me-own' }).where(eq(workoutExercises.id, 'other-we')).run();

    expect(clearLocalUser(db, ME).ok).toBe(true);
    expect(db.select().from(exercises).where(eq(exercises.id, 'me-own')).get()).toMatchObject({ ownerId: null });
    expect(db.select().from(workoutExercises).all().map((r) => r.id)).toEqual(['other-we']);
  });
});
