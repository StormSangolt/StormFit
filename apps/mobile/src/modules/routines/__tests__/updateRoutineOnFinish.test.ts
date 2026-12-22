import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, routines } from '@/db/schema';
import { readOutbox, readPendingPublishes } from '@/modules/sync';
import {
  finishWorkoutAndUpdateRoutine,
  getRoutine,
  ROUTINE_ERRORS,
  routineDraftFromWorkout,
  saveRoutine,
  startRoutine,
  workoutChangesRoutine,
  type RepositoryDeps,
} from '@/modules/routines';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getActiveWorkoutId,
  getRestSettings,
  getWorkoutView,
  moveExercise,
  restSecondsFor,
  setExerciseRest,
  updateSet,
  WORKOUT_ERRORS,
  type WorkoutView,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const ROW = 'f0000000-0000-4000-8000-000000000003';
const T0 = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

function tick(setId: string, weightKg = 100) {
  const result = updateSet(deps, setId, { weightKg, reps: 5 }, true);
  if (!result.ok) throw new Error(result.code);
}

function tickAll(view: WorkoutView) {
  for (const exercise of view.exercises) {
    for (const set of exercise.sets) tick(set.id);
  }
}

let db: AppDb;
let deps: RepositoryDeps;

beforeEach(async () => {
  db = await createTestDb();
  deps = { db, now: () => T0, newId: sequentialIds() };
  db.insert(exercises)
    .values([
      { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
      { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
      { id: ROW, name: 'Bent Over Row (Barbell)', type: 'weight_reps' },
    ])
    .run();
});

const save = (name: string, items: [string, number][]) => {
  const result = saveRoutine(deps, USER, {
    name,
    exercises: items.map(([exerciseId, targetSets]) => ({ exerciseId, targetSets })),
  });
  if (!result.ok) throw new Error(result.code);
  return result.value;
};

const start = (routineId: string) => {
  const result = startRoutine(deps, USER, routineId);
  if (!result.ok) throw new Error(result.code);
  return getWorkoutView(db, result.value)!;
};

describe('1.x update the routine when finishing a changed workout (#110)', () => {
  it('Given a workout from «Push» where I added an exercise and changed order and sets, when I finish and update the routine, then «Push» next time has the same exercises, order and sets', () => {
    const routineId = save('Push', [
      [SQUAT, 2],
      [BENCH, 2],
    ]);
    const workout = start(routineId);

    // Add a row, move it first, add an unticked set to bench and tick squat once.
    expect(addExercisesToWorkout(deps, USER, workout.id, [ROW]).ok).toBe(true);
    let view = getWorkoutView(db, workout.id)!;
    const row = view.exercises.find((e) => e.exerciseId === ROW)!;
    addSet(deps, row.id);
    expect(moveExercise(deps, USER, row.id, 0).ok).toBe(true);
    view = getWorkoutView(db, workout.id)!;
    const squat = view.exercises.find((e) => e.exerciseId === SQUAT)!;
    const bench = view.exercises.find((e) => e.exerciseId === BENCH)!;
    const rowNow = view.exercises.find((e) => e.exerciseId === ROW)!;
    tick(squat.sets[0]!.id); // squat's second set stays unticked and is discarded
    tick(bench.sets[0]!.id, 80);
    tick(bench.sets[1]!.id, 80);
    addSet(deps, bench.id); // unticked extra set does not count
    tick(rowNow.sets[0]!.id);
    tick(rowNow.sets[1]!.id);
    setExerciseRest(deps, USER, BENCH, 120);

    expect(finishWorkoutAndUpdateRoutine(deps, USER, workout.id, { title: 'Push done' }).ok).toBe(true);

    expect(getActiveWorkoutId(db, USER)).toBeNull();
    const routine = getRoutine(db, USER, routineId)!;
    expect(routine.name).toBe('Push');
    expect(routine.exercises.map((e) => [e.exerciseId, e.targetSets])).toEqual([
      [ROW, 2],
      [SQUAT, 1],
      [BENCH, 2],
    ]);

    // Rest still follows the exercise, and routine sets carry no weights from the workout.
    expect(restSecondsFor(getRestSettings(db, USER)[BENCH])).toBe(120);
    const next = start(routineId);
    expect(next.routineId).toBe(routineId);
    expect(next.exercises.map((e) => [e.exerciseId, e.sets.length])).toEqual([
      [ROW, 2],
      [SQUAT, 1],
      [BENCH, 2],
    ]);
    expect(next.exercises.flatMap((e) => e.sets).every((s) => s.completedAt === null && s.weightKg === null)).toBe(true);
    expect(readOutbox(db).some((r) => r.entity === 'workouts.routines' && r.op === 'upsert')).toBe(true);
  });

  it('Given a changed workout from a routine, when I finish without updating the routine, then the routine is unchanged', () => {
    const routineId = save('Push', [[SQUAT, 2]]);
    const workout = start(routineId);
    expect(addExercisesToWorkout(deps, USER, workout.id, [ROW]).ok).toBe(true);
    const view = getWorkoutView(db, workout.id)!;
    tick(view.exercises[0]!.sets[0]!.id);
    tick(view.exercises[1]!.sets[0]!.id);
    const routineRowsBefore = readOutbox(db).filter(
      (r) => r.entity === 'workouts.routines' || r.entity === 'workouts.routine_exercises',
    ).length;

    expect(finishWorkout(deps, USER, workout.id).ok).toBe(true);

    expect(getRoutine(db, USER, routineId)!.exercises.map((e) => [e.exerciseId, e.targetSets])).toEqual([[SQUAT, 2]]);
    const routineRowsAfter = readOutbox(db).filter(
      (r) => r.entity === 'workouts.routines' || r.entity === 'workouts.routine_exercises',
    ).length;
    expect(routineRowsAfter).toBe(routineRowsBefore);
  });

  it('Given a workout from a routine without changes or an empty workout, then the update choice is not offered', () => {
    const routineId = save('Push', [[SQUAT, 2]]);
    const routine = getRoutine(db, USER, routineId)!;
    const workout = start(routineId);

    expect(workoutChangesRoutine(routine, workout)).toBe(false);
    expect(workoutChangesRoutine(routine, { exercises: [] })).toBe(false);

    const view = getWorkoutView(db, workout.id)!;
    tickAll(view);
    expect(workoutChangesRoutine(routine, getWorkoutView(db, workout.id)!)).toBe(false);
  });

  it('Given unticked sets and an exercise with no ticked sets, when I finish and update, then only ticked sets count', () => {
    const routineId = save('Push', [[SQUAT, 3]]);
    const workout = start(routineId);
    expect(addExercisesToWorkout(deps, USER, workout.id, [ROW]).ok).toBe(true);
    const view = getWorkoutView(db, workout.id)!;
    const squat = view.exercises.find((e) => e.exerciseId === SQUAT)!;
    tick(squat.sets[0]!.id);
    tick(squat.sets[1]!.id); // third squat set and the row are unticked
    expect(workoutChangesRoutine(getRoutine(db, USER, routineId)!, getWorkoutView(db, workout.id)!)).toBe(true);

    expect(finishWorkoutAndUpdateRoutine(deps, USER, workout.id).ok).toBe(true);

    expect(getRoutine(db, USER, routineId)!.exercises.map((e) => [e.exerciseId, e.targetSets])).toEqual([[SQUAT, 2]]);
  });

  it('Given an empty workout, when I try to finish and update, then it is not finished and the routine is unchanged', () => {
    const routineId = save('Push', [[SQUAT, 2]]);
    const workout = start(routineId);

    expect(finishWorkoutAndUpdateRoutine(deps, USER, workout.id)).toEqual({
      ok: false,
      code: WORKOUT_ERRORS.noCompletedSets.code,
    });

    expect(getActiveWorkoutId(db, USER)).toBe(workout.id);
    expect(getRoutine(db, USER, routineId)!.exercises.map((e) => [e.exerciseId, e.targetSets])).toEqual([[SQUAT, 2]]);
  });

  it('Given the routine cannot be saved, when I finish and update, then everything is rolled back and the code is returned (#68)', () => {
    const routineId = save('Push', [[SQUAT, 2]]);
    const workout = start(routineId);
    expect(addExercisesToWorkout(deps, USER, workout.id, [ROW]).ok).toBe(true);
    const view = getWorkoutView(db, workout.id)!;
    tick(view.exercises[0]!.sets[0]!.id); // squat's second set is unticked, so finishing would delete it
    tick(view.exercises[1]!.sets[0]!.id);
    // A blank name, as a pull could bring from the server.
    db.update(routines).set({ name: '  ' }).where(eq(routines.id, routineId)).run();
    const workoutBefore = getWorkoutView(db, workout.id);
    const routineBefore = getRoutine(db, USER, routineId);
    const outboxBefore = readOutbox(db);

    expect(finishWorkoutAndUpdateRoutine(deps, USER, workout.id, { title: 'Push done' })).toEqual({
      ok: false,
      code: ROUTINE_ERRORS.nameMissing.code,
    });

    expect(getActiveWorkoutId(db, USER)).toBe(workout.id);
    expect(getWorkoutView(db, workout.id)).toEqual(workoutBefore);
    expect(getRoutine(db, USER, routineId)).toEqual(routineBefore);
    expect(readOutbox(db)).toEqual(outboxBefore);
    expect(readPendingPublishes(db)).toEqual([]);
  });

  it('Given a workout, when I make a routine draft, then its title is suggested and only ticked sets are kept', () => {
    const draft = routineDraftFromWorkout(
      {
        title: '  Push  ',
        exercises: [
          { exerciseId: SQUAT, sets: [{ completedAt: T0 }, { completedAt: null }] },
          { exerciseId: BENCH, sets: [{ completedAt: null }] },
        ],
      },
      'Økt mandag',
    );
    expect(draft).toEqual({
      name: 'Push',
      exercises: [{ exerciseId: SQUAT, targetSets: 1 }],
    });
  });
});
