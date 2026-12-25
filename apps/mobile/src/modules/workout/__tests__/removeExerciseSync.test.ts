import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { finishWorkoutAndUpdateRoutine, getRoutine, saveRoutine, startRoutine } from '@/modules/routines';
import { pullOwnData, pushOutbox, readOutbox } from '@/modules/sync';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { createFakeCloud } from '@/test/fakeCloud';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-20T10:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('exercises removed at finish (#301)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;
  let server: ReturnType<typeof createFakeCloud>;

  const pull = async () => {
    const pulled = await pullOwnData(db, server.remote, USER, { full: true, now: () => clock.getTime(), newId: deps.newId });
    if (!pulled.ok) throw new Error(pulled.code);
  };
  const serverIds = (entity: string) => [...server.table(entity).keys()];

  /** Squat with one done and one unfinished set, Bench with one done set; everything synced. */
  async function syncedWorkout() {
    const workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [SQUAT, BENCH]);
    const [squat, bench] = getWorkoutView(db, workoutId)!.exercises;
    updateSet(deps, squat!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    addSet(deps, squat!.id);
    updateSet(deps, bench!.sets[0]!.id, { weightKg: 80, reps: 5 }, true);
    await pushOutbox(db, server.remote, () => clock, USER);
    expect(readOutbox(db)).toEqual([]);
    return getWorkoutView(db, workoutId)!;
  }

  beforeEach(async () => {
    db = await createTestDb();
    clock = T0;
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press', type: 'weight_reps' },
      ])
      .run();
    server = createFakeCloud({ serverUpdatedAt: true, serverTime: T0, advancePerRowMs: 1_000 });
  });

  it('Given a synced workout, when I finish it with an exercise removed in the sheet and sync, then the exercise and its done sets are gone on the server and a full pull does not bring them back', async () => {
    const workout = await syncedWorkout();
    const [squat, bench] = workout.exercises;

    clock = new Date(T0.getTime() + 60_000);
    expect(finishWorkout(deps, USER, workout.id, { removedExerciseIds: [bench!.id] }).ok).toBe(true);
    await pushOutbox(db, server.remote, () => clock, USER);
    expect(readOutbox(db)).toEqual([]);

    expect(serverIds('workouts.workout_exercises')).toEqual([squat!.id]);
    expect(serverIds('workouts.sets')).toEqual([squat!.sets[0]!.id]);

    await pull();
    expect(getWorkoutView(db, workout.id)!.exercises.map((e) => [e.exerciseId, e.sets.map((s) => s.id)])).toEqual([
      [SQUAT, [squat!.sets[0]!.id]],
    ]);
  });

  it('Given a workout finished offline with an exercise removed, when a pull runs before the push, then the removed rows stay removed and go from the server on the next push', async () => {
    const workout = await syncedWorkout();
    const bench = workout.exercises[1]!;

    clock = new Date(T0.getTime() + 60_000);
    expect(finishWorkout(deps, USER, workout.id, { removedExerciseIds: [bench.id] }).ok).toBe(true);
    await pull();
    expect(getWorkoutView(db, workout.id)!.exercises.map((e) => e.exerciseId)).toEqual([SQUAT]);

    await pushOutbox(db, server.remote, () => clock, USER);
    expect(serverIds('workouts.workout_exercises')).not.toContain(bench.id);
  });

  it('Given every done set is in removed exercises, when I finish, then nothing changes and it fails with noCompletedSets', async () => {
    const workout = await syncedWorkout();
    const ids = workout.exercises.map((e) => e.id);

    const result = finishWorkout(deps, USER, workout.id, { removedExerciseIds: ids });

    expect(result).toMatchObject({ ok: false, code: WORKOUT_ERRORS.noCompletedSets.code });
    expect(getWorkoutView(db, workout.id)!.exercises).toHaveLength(2);
  });

  it('Given a routine workout, when I finish and update the routine with an exercise removed, then the routine does not get that exercise', async () => {
    const saved = saveRoutine(deps, USER, { name: 'Push', exercises: [{ exerciseId: SQUAT, targetSets: 1 }] });
    if (!saved.ok) throw new Error(saved.code);
    const started = startRoutine(deps, USER, saved.value);
    if (!started.ok) throw new Error(started.code);
    addExercisesToWorkout(deps, USER, started.value, [BENCH]);
    const [squat, bench] = getWorkoutView(db, started.value)!.exercises;
    updateSet(deps, squat!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    addSet(deps, squat!.id);
    const second = getWorkoutView(db, started.value)!.exercises[0]!.sets[1]!;
    updateSet(deps, second.id, { weightKg: 100, reps: 5 }, true);
    updateSet(deps, bench!.sets[0]!.id, { weightKg: 80, reps: 5 }, true);

    expect(finishWorkoutAndUpdateRoutine(deps, USER, started.value, { removedExerciseIds: [bench!.id] }).ok).toBe(true);

    expect(getRoutine(db, USER, saved.value)!.exercises.map((e) => [e.exerciseId, e.targetSets])).toEqual([[SQUAT, 2]]);
  });
});
