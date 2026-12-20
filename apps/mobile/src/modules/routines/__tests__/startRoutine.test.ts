import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { deleteRoutine, getRoutine, type RepositoryDeps, ROUTINE_ERRORS, saveRoutine, startRoutine } from '@/modules/routines';
import {
  deleteSet,
  finishWorkout,
  getActiveWorkoutId,
  getRestSettings,
  getWorkoutView,
  restSecondsFor,
  setExerciseRest,
  updateSet,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import { readOutbox } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.13 start a workout from a routine', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    // Only the local database: no network client is passed anywhere.
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
      ])
      .run();
  });

  const routine = (name: string, items: [string, number][]) => {
    const result = saveRoutine(deps, USER, { name, exercises: items.map(([exerciseId, targetSets]) => ({ exerciseId, targetSets })) });
    if (!result.ok) throw new Error(result.code);
    return result.value;
  };

  const start = (routineId: string) => {
    const result = startRoutine(deps, USER, routineId);
    if (!result.ok) throw new Error(result.code);
    return getWorkoutView(db, result.value)!;
  };

  const finish = (workoutId: string) => {
    const view = getWorkoutView(db, workoutId)!;
    updateSet(deps, view.exercises[0]!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    expect(finishWorkout(deps, USER, workoutId).ok).toBe(true);
  };

  it('Given a routine with squat (3 sets) and bench (2 sets), when I tap «Start rutine», then an active workout starts with squat and 3 empty, unticked sets before bench with 2', () => {
    const id = routine('Full body', [
      [SQUAT, 3],
      [BENCH, 2],
    ]);

    const workout = start(id);

    expect(getActiveWorkoutId(db, USER)).toBe(workout.id);
    expect(workout.routineId).toBe(id);
    expect(workout.exercises.map((e) => [e.exerciseId, e.sets.length])).toEqual([
      [SQUAT, 3],
      [BENCH, 2],
    ]);
    const allSets = workout.exercises.flatMap((e) => e.sets);
    expect(allSets.every((s) => s.completedAt === null && s.weightKg === null && s.reps === null)).toBe(true);
  });

  it('Given a routine with bench (3 sets), when I start it, remove one set and finish, then the routine still has 3 sets and the next workout from it starts with 3', () => {
    const id = routine('Push', [[BENCH, 3]]);
    const first = start(id);

    expect(deleteSet(deps, first.exercises[0]!.sets[2]!.id).ok).toBe(true);
    expect(getWorkoutView(db, first.id)!.exercises[0]!.sets).toHaveLength(2);
    finish(first.id);

    expect(getRoutine(db, USER, id)!.exercises[0]!.targetSets).toBe(3);
    const next = start(id);
    expect(next.exercises[0]!.sets).toHaveLength(3);
    // Its own copy: new rows, nothing shared with the first workout.
    expect(next.exercises[0]!.id).not.toBe(first.exercises[0]!.id);
  });

  it('Given no network, when I start a routine, then the workout starts (local SQLite only)', () => {
    const id = routine('Push', [[BENCH, 3]]);
    // The start reads and writes only `deps.db`; there is no network dependency to fail.
    const workout = start(id);
    expect(getActiveWorkoutId(db, USER)).toBe(workout.id);
  });

  it('Given rest 2:00 on bench, when I change it to 3:00 in a workout from routine A, then 3:00 is used for bench in the next workout from routine B', () => {
    const a = routine('A', [[BENCH, 3]]);
    const b = routine('B', [
      [SQUAT, 3],
      [BENCH, 2],
    ]);
    setExerciseRest(deps, USER, BENCH, 120);

    const fromA = start(a);
    setExerciseRest(deps, USER, BENCH, 180);
    finish(fromA.id);

    const fromB = start(b);
    const bench = fromB.exercises.find((e) => e.exerciseId === BENCH)!;
    expect(restSecondsFor(getRestSettings(db, USER)[bench.exerciseId])).toBe(180);
  });

  it('Given an active workout, when I start a routine, then nothing changes and I am told a workout is active', () => {
    const id = routine('Push', [[BENCH, 3]]);
    const active = start(id);

    expect(startRoutine(deps, USER, id)).toEqual({ ok: false, code: WORKOUT_ERRORS.activeExists.code });
    expect(getActiveWorkoutId(db, USER)).toBe(active.id);
  });

  it('Given a workout started from a routine, when I delete the routine, then the workout and its sets are kept and the workout can sync without the routine', () => {
    const id = routine('Push', [[BENCH, 3]]);
    const workout = start(id);
    updateSet(deps, workout.exercises[0]!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);

    expect(deleteRoutine(deps, USER, id).ok).toBe(true);

    // Kept: the workout, its exercise and all three sets (the ticked one too), now without the link.
    const kept = getWorkoutView(db, workout.id)!;
    expect(kept.routineId).toBeNull();
    expect(kept.exercises[0]!.sets).toHaveLength(3);
    expect(kept.exercises[0]!.sets[0]!.completedAt).not.toBeNull();

    // Sync: nothing queued points at the deleted routine, and no routine row is left to upload, only its delete.
    const queued = readOutbox(db);
    const naming = queued.filter((r) => (JSON.parse(r.payload) as { routine_id?: string }).routine_id === id);
    expect(naming).toEqual([]);
    expect(queued.filter((r) => r.entity.startsWith('workouts.routine'))).toEqual([
      expect.objectContaining({ entity: 'workouts.routines', entityId: id, op: 'delete' }),
    ]);
    const workoutRows = queued.filter((r) => r.entity === 'workouts.workouts');
    expect(workoutRows.length).toBeGreaterThan(0);
    for (const r of workoutRows) expect(JSON.parse(r.payload)).toMatchObject({ id: workout.id, routine_id: null });

    // And it can still be finished as usual.
    finish(workout.id);
    expect(getWorkoutView(db, workout.id)!.endedAt).toEqual(T0);
  });

  it('Given a workout from a routine created offline, when I delete the routine, then the queue still sends the workout before its exercises and sets', () => {
    const id = routine('Push', [[BENCH, 3]]);
    const workout = start(id);
    updateSet(deps, workout.exercises[0]!.sets[0]!.id, { weightKg: 80, reps: 8 }, true);
    // Nothing synced yet: the queue is in the order the rows were written.
    const order = () => readOutbox(db).map((r) => r.entity);
    const firstWorkoutBefore = order().indexOf('workouts.workouts');

    deleteRoutine(deps, USER, id);

    const after = order();
    const firstWorkout = after.indexOf('workouts.workouts');
    const firstExercise = after.indexOf('workouts.workout_exercises');
    const firstSet = after.indexOf('workouts.sets');
    expect(firstWorkout).toBeGreaterThanOrEqual(0);
    expect(firstWorkout).toBeLessThan(firstExercise);
    expect(firstExercise).toBeLessThan(firstSet);
    // The workout's queued row was fixed where it was, not moved to the back.
    expect(firstWorkout).toBeLessThanOrEqual(firstWorkoutBefore);
    expect(after.lastIndexOf('workouts.workouts')).toBeLessThan(firstExercise);
  });

  it('Given a deleted routine, when I start it, then it fails with not found', () => {
    expect(startRoutine(deps, USER, '00000000-0000-4000-8000-0000000000ff')).toEqual({
      ok: false,
      code: ROUTINE_ERRORS.notFound.code,
    });
  });
});
