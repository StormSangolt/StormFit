import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import {
  addExercisesToWorkout,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  startWorkoutFromPlan,
  updateExerciseNotes,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const BENCH = TEST_BENCH_ID;
const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date('2026-12-03T17:00:00.000Z');
const library = TEST_EXERCISES;

describe('#33 an exercise note follows the exercise to the next workout', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;

  beforeEach(async () => {
    db = await createTestDb();
    seedExerciseLibrary(db, library);
    clock = T0;
    let n = 0;
    deps = { db, now: () => clock, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
  });

  /** Logs a bench workout for `user` with `note` on bench, `daysLater` after T0, and finishes it. */
  function benchWorkout(user: string, note: string | null, daysLater: number) {
    clock = new Date(T0.getTime() + daysLater * DAY);
    const started = startWorkoutFromPlan(deps, user, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const item = getWorkoutView(db, started.value)!.exercises[0]!;
    updateExerciseNotes(deps, user, item.id, note ?? '');
    updateSet(deps, item.sets[0]!.id, { weightKg: 80, reps: 8 }, true);
    finishWorkout(deps, user, started.value);
    return started.value;
  }

  test('Given I wrote «albuer inn» on bench last week, when I add bench to a new workout, then I see the note and can change it', () => {
    const last = benchWorkout(USER, 'albuer inn', 0);

    clock = new Date(T0.getTime() + 7 * DAY);
    const id = startEmptyWorkout(deps, USER);
    expect(addExercisesToWorkout(deps, USER, id, [BENCH]).ok).toBe(true);
    const item = getWorkoutView(db, id)!.exercises[0]!;
    expect(item.notes).toBe('albuer inn');

    expect(updateExerciseNotes(deps, USER, item.id, 'albuer inn, skuldre ned').ok).toBe(true);
    expect(getWorkoutView(db, id)!.exercises[0]!.notes).toBe('albuer inn, skuldre ned');
    // Last week's workout keeps its own note.
    expect(getWorkoutView(db, last)!.exercises[0]!.notes).toBe('albuer inn');
  });

  test('Given a note on bench, when I start a workout from a routine with bench, then the note is there', () => {
    benchWorkout(USER, 'albuer inn', 0);
    clock = new Date(T0.getTime() + 7 * DAY);
    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 3 }] });
    expect(started.ok && getWorkoutView(db, started.value)!.exercises[0]!.notes).toBe('albuer inn');
  });

  test('Given I cleared the note last time, then an older note does not come back', () => {
    benchWorkout(USER, 'albuer inn', 0);
    benchWorkout(USER, null, 7);
    clock = new Date(T0.getTime() + 14 * DAY);
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [BENCH]);
    expect(getWorkoutView(db, id)!.exercises[0]!.notes).toBeNull();
  });

  test('Given another user wrote a note on bench, then my new workout does not get it', () => {
    benchWorkout(OTHER, 'hemmelig', 0);
    clock = new Date(T0.getTime() + 7 * DAY);
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [BENCH]);
    expect(getWorkoutView(db, id)!.exercises[0]!.notes).toBeNull();
  });
});
