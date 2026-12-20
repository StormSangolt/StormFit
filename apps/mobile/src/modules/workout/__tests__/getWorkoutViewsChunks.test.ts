import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import {
  finishWorkout,
  getWorkoutViews,
  type RepositoryDeps,
  startWorkoutFromPlan,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-01-01T17:00:00.000Z');
const library = TEST_EXERCISES;

describe('#194 getWorkoutViews handles more ids than fit in one SQLite IN list', () => {
  it('Given 1000 finished workouts, when all ids are read at once, then every workout comes back with its sets, in the order of the ids', async () => {
    const db: AppDb = await createTestDb();
    seedExerciseLibrary(db, library);
    let n = 0;
    let clock = T0;
    const deps: RepositoryDeps = { db, now: () => clock, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };

    const ids: string[] = [];
    for (let i = 0; i < 1000; i++) {
      clock = new Date(T0.getTime() + i * 60_000);
      const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
      if (!started.ok) throw new Error(started.code);
      ids.push(started.value);
      const setId = getWorkoutViews(db, [started.value])[0]!.exercises[0]!.sets[0]!.id;
      updateSet(deps, setId, { weightKg: 80, reps: 8 }, true);
      finishWorkout(deps, USER, started.value);
    }

    const views = getWorkoutViews(db, ids);

    expect(views.map((v) => v.id)).toEqual(ids);
    expect(views.every((v) => v.exercises[0]?.sets.length === 1)).toBe(true);
  }, 120_000);
});
