import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import { listRoutines, saveRoutine } from '@/modules/routines';
import { adoptLocalUser, pushOutbox, readOutbox } from '@/modules/sync';
import {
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

const OFFLINE_USER = '00000000-0000-4000-8000-000000000001'; // the fixed user of an offline build
const ACCOUNT = '00000000-0000-4000-8000-0000000000aa'; // the account that signs in later
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-10T17:00:00.000Z');
const library = TEST_EXERCISES;

function sequentialIds(): () => string {
  let n = 100;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('first sign-in after using an offline build', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    seedExerciseLibrary(db, library);
  });

  function logOfflineWorkout(): string {
    const started = startWorkoutFromPlan(deps, OFFLINE_USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const set = getWorkoutView(db, started.value)?.exercises[0]?.sets[0];
    if (!set) throw new Error('no set');
    updateSet(deps, set.id, { weightKg: 80, reps: 8 }, true);
    finishWorkout(deps, OFFLINE_USER, started.value);
    return started.value;
  }

  test('Given workouts and a routine saved offline, when I sign in, then they are in my history and sync sends them as mine', async () => {
    const workoutId = logOfflineWorkout();
    const routine = saveRoutine(deps, OFFLINE_USER, { name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });
    expect(routine.ok).toBe(true);

    expect(adoptLocalUser(db, OFFLINE_USER, ACCOUNT)).toEqual({ workouts: 1, routines: 1, bodyMeasurements: 0 });

    expect(listFinishedWorkoutIds(db, ACCOUNT)).toEqual([workoutId]);
    expect(listFinishedWorkoutIds(db, OFFLINE_USER)).toEqual([]);
    expect(listRoutines(db, ACCOUNT).map((r) => r.name)).toEqual(['Push']);

    const server = createFakeCloud();
    const result = await pushOutbox(db, server.remoteFor(ACCOUNT), undefined, ACCOUNT);
    expect(result.failedCode).toBeUndefined();
    expect(readOutbox(db)).toEqual([]);
    expect(server.table('workouts.workouts').get(workoutId)?.user_id).toBe(ACCOUNT);
  });

  test('Given nothing was saved offline, when I sign in, then nothing moves and running it again changes nothing', () => {
    expect(adoptLocalUser(db, OFFLINE_USER, ACCOUNT)).toEqual({ workouts: 0, routines: 0, bodyMeasurements: 0 });
    logOfflineWorkout();
    adoptLocalUser(db, OFFLINE_USER, ACCOUNT);
    expect(adoptLocalUser(db, OFFLINE_USER, ACCOUNT)).toEqual({ workouts: 0, routines: 0, bodyMeasurements: 0 });
  });
});
