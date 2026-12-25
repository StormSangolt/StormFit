import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  fillFromPrevious,
  formatPreviousSet,
  getPreviousSets,
  getWorkoutView,
  type RepositoryDeps,
  setFieldsFor,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const MONDAY = new Date('2026-12-07T17:00:00.000Z');
const WEDNESDAY = new Date('2026-12-09T17:00:00.000Z');
const TODAY = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.14 previous weight and reps', () => {
  let db: AppDb;
  let clock: Date;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    clock = MONDAY;
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
  });

  /** Logs and finishes a workout at `at` with the given squat sets (weight, reps). */
  const logSquat = (at: Date, logged: [number, number][], userId = USER) => {
    clock = at;
    const id = startEmptyWorkout(deps, userId);
    addExercisesToWorkout(deps, userId, id, [SQUAT]);
    const exerciseRow = getWorkoutView(db, id)!.exercises[0]!;
    for (let i = 1; i < logged.length; i++) addSet(deps, exerciseRow.id);
    getWorkoutView(db, id)!.exercises[0]!.sets.forEach((s, i) => {
      const [weightKg, reps] = logged[i]!;
      updateSet(deps, s.id, { weightKg, reps }, true);
    });
    finishWorkout(deps, userId, id);
  };

  const shown = (exerciseId: string) =>
    (getPreviousSets(db, USER, [exerciseId]).get(exerciseId) ?? []).map((v) =>
      formatPreviousSet(setFieldsFor('weight_reps'), v, ','),
    );

  it('Given last workout had squat 100 kg × 5 and 100 kg × 4, when I add squat to a new workout, then set 1 shows «100 kg × 5» and set 2 «100 kg × 4»', () => {
    logSquat(WEDNESDAY, [
      [100, 5],
      [100, 4],
    ]);
    clock = TODAY;
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT]);

    expect(shown(SQUAT)).toEqual(['100 kg × 5', '100 kg × 4']);
  });

  it('uses the newest workout, not an older one, and ignores the workout in progress', () => {
    logSquat(MONDAY, [[90, 5]]);
    logSquat(WEDNESDAY, [[95, 5]]);
    clock = TODAY;
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT]);
    updateSet(deps, getWorkoutView(db, id)!.exercises[0]!.sets[0]!.id, { weightKg: 140, reps: 1 }, true);

    expect(shown(SQUAT)).toEqual(['95 kg × 5']);
  });

  it('skips a newer finished workout where the exercise had no completed sets', () => {
    logSquat(MONDAY, [[90, 5]]);
    clock = WEDNESDAY;
    const skippedId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, skippedId, [SQUAT]);
    // Finish without ticking any set for Squat.
    finishWorkout(deps, USER, skippedId);

    expect(shown(SQUAT)).toEqual(['90 kg × 5']);
  });

  it("shows nothing for an exercise never done before, or only done by someone else", () => {
    logSquat(WEDNESDAY, [[100, 5]], OTHER_USER);
    expect(shown(SQUAT)).toEqual([]);
    expect(shown(BENCH)).toEqual([]);
  });

  it('formats decimals with the language separator and leaves out empty fields', () => {
    expect(formatPreviousSet(['weight', 'reps'], { weightKg: 102.5, reps: 3, durationS: null, distanceM: null }, ',')).toBe('102,5 kg × 3');
    expect(formatPreviousSet(['weight', 'reps'], { weightKg: null, reps: 8, durationS: null, distanceM: null }, '.')).toBe('8');
  });
});

describe('last time inside the inputs', () => {
  it('Given last time was 100 kg × 5, when I tick an empty set, then it is saved as 100 × 5; typed values win', () => {
    expect(fillFromPrevious(['', ''], ['100', '5'])).toEqual(['100', '5']);
    expect(fillFromPrevious(['105', ''], ['100', '5'])).toEqual(['105', '5']);
    expect(fillFromPrevious(['', ''], ['', ''])).toEqual(['', '']);
  });

  it('shows a compact line in the small «Forrige» column', () => {
    expect(formatPreviousSet(['weight', 'reps'], { weightKg: 102.5, reps: 3, durationS: null, distanceM: null }, ',', false)).toBe('102,5×3');
  });
});
