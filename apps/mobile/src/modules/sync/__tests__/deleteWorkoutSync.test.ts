import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import { pushOutbox, readOutbox } from '@/modules/sync';
import {
  deleteWorkout,
  finishWorkout,
  getWorkoutView,
  listFinishedWorkoutIds,
  startWorkoutFromPlan,
  updateSet,
  type RepositoryDeps,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { createFakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-10T17:00:00.000Z');
const library = TEST_EXERCISES;

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('#41 delete a synced workout', () => {
  test('Given a synced workout, when I delete it, then it is gone locally and on the server', async () => {
    const db: AppDb = await createTestDb();
    seedExerciseLibrary(db, library);
    const deps: RepositoryDeps = { db, now: () => T0, newId: sequentialIds() };

    const server = createFakeCloud();

    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 2 }] });
    if (!started.ok) throw new Error(started.code);
    for (const s of getWorkoutView(db, started.value)!.exercises[0]!.sets) {
      updateSet(deps, s.id, { weightKg: 100, reps: 5 }, true);
    }
    finishWorkout(deps, USER, started.value);
    await pushOutbox(db, server.remote, undefined, USER);
    expect(server.table('workouts.workouts').has(started.value)).toBe(true);
    expect(server.table('workouts.sets').size).toBe(2);

    const deleted = deleteWorkout(deps, USER, started.value);
    expect(deleted.ok).toBe(true);
    expect(getWorkoutView(db, started.value)).toBeNull();
    expect(listFinishedWorkoutIds(db, USER)).toEqual([]);

    const pushed = await pushOutbox(db, server.remote, undefined, USER);
    expect(pushed.failedCode).toBeUndefined();
    expect(server.table('workouts.workouts').size).toBe(0);
    expect(server.table('workouts.workout_exercises').size).toBe(0);
    expect(server.table('workouts.sets').size).toBe(0);
    expect(readOutbox(db)).toEqual([]);
  });
});
