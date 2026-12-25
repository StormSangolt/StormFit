import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getActiveWorkoutId,
  getPreviousSets,
  getWorkoutView,
  type RepositoryDeps,
  startWorkoutAgain,
  updateSet,
  WORKOUT_ERRORS,
  type WorkoutView,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const MONDAY = new Date('2026-12-07T17:00:00.000Z');
const TODAY = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.x train this again from history (#84)', () => {
  let db: AppDb;
  let clock: Date;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    clock = MONDAY;
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
      ])
      .run();
  });

  /** Logs and finishes a workout at `at` with the given exercises and logged sets. */
  const logWorkout = (
    at: Date,
    entries: { exerciseId: string; sets: [number, number][] }[],
    userId = USER,
  ): WorkoutView => {
    clock = at;
    const id = startEmptyWorkout(deps, userId);
    addExercisesToWorkout(deps, userId, id, entries.map((e) => e.exerciseId));
    const view = getWorkoutView(db, id)!;
    view.exercises.forEach((exercise, index) => {
      const values = entries[index]!.sets;
      for (let i = exercise.sets.length; i < values.length; i++) addSet(deps, exercise.id);
      getWorkoutView(db, id)!.exercises[index]!.sets.forEach((s, i) => {
        const [weightKg, reps] = values[i]!;
        updateSet(deps, s.id, { weightKg, reps }, true);
      });
    });
    const result = finishWorkout(deps, userId, id);
    if (!result.ok) throw new Error(result.code);
    return getWorkoutView(db, id)!;
  };

  it("Given Monday's workout in history, when I tap «Tren denne igjen», then an active workout starts with the same exercises in order, previous weights as suggestions, and all new sets unticked", () => {
    const saved = logWorkout(MONDAY, [
      {
        exerciseId: SQUAT,
        sets: [
          [100, 5],
          [100, 4],
          [95, 6],
        ],
      },
      {
        exerciseId: BENCH,
        sets: [
          [80, 8],
          [80, 7],
        ],
      },
    ]);
    clock = TODAY;

    const result = startWorkoutAgain(deps, USER, saved.id);
    expect(result.ok).toBe(true);
    const newId = result.ok ? result.value : '';

    expect(getActiveWorkoutId(db, USER)).toBe(newId);
    const next = getWorkoutView(db, newId)!;
    expect(next.routineId).toBeNull();
    expect(next.exercises.map((e) => e.exerciseId)).toEqual([SQUAT, BENCH]);
    expect(next.exercises.map((e) => e.sets.length)).toEqual([3, 2]);
    const newSets = next.exercises.flatMap((e) => e.sets);
    expect(newSets.every((s) => s.completedAt === null && s.weightKg === null && s.reps === null)).toBe(true);

    const previous = getPreviousSets(
      db,
      USER,
      next.exercises.map((e) => e.exerciseId),
    );
    expect(previous.get(SQUAT)?.map((s) => [s.weightKg, s.reps])).toEqual([
      [100, 5],
      [100, 4],
      [95, 6],
    ]);
    expect(previous.get(BENCH)?.map((s) => [s.weightKg, s.reps])).toEqual([
      [80, 8],
      [80, 7],
    ]);

    // The saved workout is left as it was.
    expect(getWorkoutView(db, saved.id)!.exercises.flatMap((e) => e.sets).every((s) => s.completedAt !== null)).toBe(true);
  });

  it('Given a workout is already active, when I train the saved workout again, then it says a workout is active and keeps it; choosing to start anyway replaces it', () => {
    const saved = logWorkout(MONDAY, [{ exerciseId: SQUAT, sets: [[100, 5]] }]);
    clock = TODAY;
    const activeId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, activeId, [BENCH]);
    updateSet(deps, getWorkoutView(db, activeId)!.exercises[0]!.sets[0]!.id, { weightKg: 50, reps: 5 }, true);

    expect(startWorkoutAgain(deps, USER, saved.id)).toEqual({ ok: false, code: WORKOUT_ERRORS.activeExists.code });
    expect(getActiveWorkoutId(db, USER)).toBe(activeId);
    expect(getWorkoutView(db, activeId)!.exercises[0]!.sets[0]!.completedAt).not.toBeNull();

    const replaced = startWorkoutAgain(deps, USER, saved.id, { discardActive: true });
    expect(replaced.ok).toBe(true);
    const newId = replaced.ok ? replaced.value : '';
    expect(newId).not.toBe(activeId);
    expect(getWorkoutView(db, activeId)).toBeNull();
    expect(getActiveWorkoutId(db, USER)).toBe(newId);
    expect(getWorkoutView(db, newId)!.exercises.map((e) => e.exerciseId)).toEqual([SQUAT]);
  });

  it("only trains the user's own finished workouts, failing with notSaved otherwise", () => {
    const saved = logWorkout(MONDAY, [{ exerciseId: SQUAT, sets: [[100, 5]] }]);

    expect(startWorkoutAgain(deps, OTHER_USER, saved.id)).toEqual({
      ok: false,
      code: WORKOUT_ERRORS.notSaved.code,
    });

    clock = TODAY;
    const activeId = startEmptyWorkout(deps, USER);
    expect(startWorkoutAgain(deps, USER, activeId)).toEqual({
      ok: false,
      code: WORKOUT_ERRORS.notSaved.code,
    });
    expect(startWorkoutAgain(deps, USER, '00000000-0000-4000-8000-0000000000ff')).toEqual({
      ok: false,
      code: WORKOUT_ERRORS.notSaved.code,
    });
  });
});
