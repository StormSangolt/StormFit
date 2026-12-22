import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import { listRoutines } from '@/modules/routines';
import { pullOwnData, pushOutbox, readOutbox, SYNC_ERRORS } from '@/modules/sync';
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

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-10T17:00:00.000Z');
const T1 = new Date('2026-12-10T18:00:00.000Z');
const library = TEST_EXERCISES;

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('#38 pull own workouts to a fresh install', () => {
  test('Given I have workouts on the server, when I sign in on a fresh install, then all my workouts appear locally and stay available offline', async () => {
    const cloud = createFakeCloud({ tombstones: true });

    // Phone 1 logs two workouts and pushes them to the server.
    const phone1: AppDb = await createTestDb();
    seedExerciseLibrary(phone1, library);
    let clock = T0;
    const deps1: RepositoryDeps = { db: phone1, now: () => clock, newId: sequentialIds() };

    const logOnPhone1 = (weightKg: number, reps: number, offsetMin: number) => {
      clock = new Date(T0.getTime() + offsetMin * 60_000);
      const started = startWorkoutFromPlan(deps1, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 2 }] });
      if (!started.ok) throw new Error(started.code);
      for (const s of getWorkoutView(phone1, started.value)!.exercises[0]!.sets) {
        updateSet(deps1, s.id, { weightKg, reps }, true);
      }
      finishWorkout(deps1, USER, started.value);
      return started.value;
    };

    const w1 = logOnPhone1(80, 8, 0);
    const w2 = logOnPhone1(85, 6, 120);
    // Also store a routine on the server (including stringified numeric values like PostgREST can return).
    await cloud.remote.upsert('workouts.routines', [
      { id: '00000000-0000-4000-8000-000000000900', owner_id: USER, name: 'Push A', created_at: T0.toISOString(), updated_at: T0.toISOString() },
    ]);
    await cloud.remote.upsert('workouts.routine_exercises', [
      {
        id: '00000000-0000-4000-8000-000000000901',
        routine_id: '00000000-0000-4000-8000-000000000900',
        exercise_id: BENCH,
        position: 0,
        target_sets: 3,
        target_reps_min: 6,
        target_reps_max: 8,
        updated_at: T0.toISOString(),
      },
    ]);
    await pushOutbox(phone1, cloud.remote, () => T1, USER);

    // Phone 2 is a brand-new install with an empty database (only bundled exercises seeded).
    const phone2: AppDb = await createTestDb();
    seedExerciseLibrary(phone2, library);
    expect(listFinishedWorkoutIds(phone2, USER)).toEqual([]);

    const pulled = await pullOwnData(phone2, cloud.remote, USER);
    expect(pulled.ok).toBe(true);
    if (pulled.ok) {
      expect(pulled.value.workouts).toBe(2);
      expect(pulled.value.sets).toBe(4);
      expect(pulled.value.routines).toBe(1);
    }

    // Pull must never queue outbox rows (otherwise it would re-push everything).
    expect(readOutbox(phone2)).toEqual([]);

    // Turn off the network: all workouts, sets and routines remain readable locally.
    cloud.setOffline(true);
    expect(listFinishedWorkoutIds(phone2, USER)).toEqual([w2, w1]);
    const view = getWorkoutView(phone2, w2)!;
    expect(view.exercises[0]?.sets.map((s) => [s.weightKg, s.reps])).toEqual([
      [85, 6],
      [85, 6],
    ]);
    expect(listRoutines(phone2, USER).map((r) => r.name)).toEqual(['Push A']);

    // Pulling while offline returns a typed failure instead of throwing.
    const offlinePull = await pullOwnData(phone2, cloud.remote, USER);
    expect(offlinePull).toMatchObject({ ok: false, code: SYNC_ERRORS.pullFailed.code, status: null });
  });

  test('Given a workout has pending local changes in the outbox, when pull runs with older server data, then the local edits are preserved', async () => {
    const cloud = createFakeCloud({ tombstones: true });
    const db = await createTestDb();
    seedExerciseLibrary(db, library);
    let clock = T0;
    const deps: RepositoryDeps = { db, now: () => clock, newId: sequentialIds() };

    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const setId = getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!.id;
    updateSet(deps, setId, { weightKg: 80, reps: 5 }, true);
    finishWorkout(deps, USER, started.value);
    await pushOutbox(db, cloud.remote, () => clock, USER);

    // Edit locally while offline (leaves a pending row in outbox).
    clock = T1;
    updateSet(deps, setId, { weightKg: 95, reps: 5 }, true);

    // Pull runs before the local edit is pushed: server still has 80 kg, local 95 kg must win.
    const pulled = await pullOwnData(db, cloud.remote, USER);
    expect(pulled.ok).toBe(true);
    expect(getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!.weightKg).toBe(95);
  });

  test('Given pull runs twice for the same server data, then nothing is duplicated and server-deleted workouts are removed locally', async () => {
    const cloud = createFakeCloud({ tombstones: true });
    const phone1 = await createTestDb();
    seedExerciseLibrary(phone1, library);
    const deps1: RepositoryDeps = { db: phone1, now: () => T0, newId: sequentialIds() };
    const started = startWorkoutFromPlan(deps1, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const setId = getWorkoutView(phone1, started.value)!.exercises[0]!.sets[0]!.id;
    updateSet(deps1, setId, { weightKg: 100, reps: 5 }, true);
    finishWorkout(deps1, USER, started.value);
    await pushOutbox(phone1, cloud.remote, () => T0, USER);

    const phone2 = await createTestDb();
    seedExerciseLibrary(phone2, library);
    await pullOwnData(phone2, cloud.remote, USER);
    await pullOwnData(phone2, cloud.remote, USER);
    expect(listFinishedWorkoutIds(phone2, USER)).toEqual([started.value]);
    expect(getWorkoutView(phone2, started.value)!.exercises[0]!.sets).toHaveLength(1);

    // Deleted on the server (e.g. from Phone 1): disappears on Phone 2 at next pull.
    await cloud.remote.remove('workouts.workouts', [started.value]);
    await pullOwnData(phone2, cloud.remote, USER);
    expect(listFinishedWorkoutIds(phone2, USER)).toEqual([]);
  });
});

describe('#173 pull deletes only what the server marked as deleted', () => {
  const ROUTINE = '00000000-0000-4000-8000-000000000900';

  /** Phone 1 logs one finished workout and a routine, pushes them; phone 2 pulls them. */
  async function syncedToSecondPhone() {
    const cloud = createFakeCloud({ tombstones: true });
    const phone1 = await createTestDb();
    seedExerciseLibrary(phone1, library);
    const deps1: RepositoryDeps = { db: phone1, now: () => T0, newId: sequentialIds() };
    const started = startWorkoutFromPlan(deps1, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const setId = getWorkoutView(phone1, started.value)!.exercises[0]!.sets[0]!.id;
    updateSet(deps1, setId, { weightKg: 100, reps: 5 }, true);
    finishWorkout(deps1, USER, started.value);
    await pushOutbox(phone1, cloud.remote, () => T0, USER);
    await cloud.remote.upsert('workouts.routines', [
      { id: ROUTINE, owner_id: USER, name: 'Push A', created_at: T0.toISOString(), updated_at: T0.toISOString() },
    ]);

    const phone2 = await createTestDb();
    seedExerciseLibrary(phone2, library);
    const first = await pullOwnData(phone2, cloud.remote, USER);
    expect(first.ok).toBe(true);
    expect(listFinishedWorkoutIds(phone2, USER)).toEqual([started.value]);
    expect(listRoutines(phone2, USER).map((r) => r.id)).toEqual([ROUTINE]);
    return { cloud, phone2, workoutId: started.value };
  }

  test('Given a synced workout is missing from the server response without a tombstone, when pull runs, then the workout is kept locally', async () => {
    const { cloud, phone2, workoutId } = await syncedToSecondPhone();

    // The server suddenly returns nothing (new/reset project, RLS filter, paging gap): no tombstones.
    cloud.table('workouts.workouts').clear();
    cloud.table('workouts.workout_exercises').clear();
    cloud.table('workouts.sets').clear();
    cloud.table('workouts.routines').clear();

    const pulled = await pullOwnData(phone2, cloud.remote, USER);
    expect(pulled.ok).toBe(true);
    expect(listFinishedWorkoutIds(phone2, USER)).toEqual([workoutId]);
    expect(getWorkoutView(phone2, workoutId)!.exercises[0]!.sets.map((s) => [s.weightKg, s.reps])).toEqual([[100, 5]]);
    expect(listRoutines(phone2, USER).map((r) => r.id)).toEqual([ROUTINE]);
  });

  test('Given a workout was deleted on another phone, when pull runs, then it disappears locally', async () => {
    const { cloud, phone2, workoutId } = await syncedToSecondPhone();

    await cloud.remote.remove('workouts.workouts', [workoutId]);
    await cloud.remote.remove('workouts.routines', [ROUTINE]);

    const pulled = await pullOwnData(phone2, cloud.remote, USER);
    expect(pulled.ok).toBe(true);
    expect(listFinishedWorkoutIds(phone2, USER)).toEqual([]);
    expect(listRoutines(phone2, USER)).toEqual([]);
  });

  test('Given a deleted workout was pushed again by another phone, when pull runs, then it is kept even if an old tombstone is returned', async () => {
    const { cloud, phone2, workoutId } = await syncedToSecondPhone();

    // Stale tombstone and live row at the same time (e.g. tombstone read before the re-insert).
    cloud.tombstones.set(workoutId, { entity_id: workoutId, kind: 'workout', user_id: USER });

    const pulled = await pullOwnData(phone2, cloud.remote, USER);
    expect(pulled.ok).toBe(true);
    expect(listFinishedWorkoutIds(phone2, USER)).toEqual([workoutId]);
  });

  test('Given I edited a workout locally that another phone deleted, when pull runs before my edit is pushed, then my workout is kept', async () => {
    const { cloud, phone2, workoutId } = await syncedToSecondPhone();
    const deps2: RepositoryDeps = { db: phone2, now: () => T1, newId: sequentialIds() };
    const setId = getWorkoutView(phone2, workoutId)!.exercises[0]!.sets[0]!.id;
    updateSet(deps2, setId, { weightKg: 105, reps: 5 }, true);

    await cloud.remote.remove('workouts.workouts', [workoutId]);
    await pullOwnData(phone2, cloud.remote, USER, { newId: deps2.newId });
    expect(listFinishedWorkoutIds(phone2, USER)).toEqual([workoutId]);
    expect(getWorkoutView(phone2, workoutId)!.exercises[0]!.sets[0]!.weightKg).toBe(105);
  });

});
