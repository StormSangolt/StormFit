import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { roundWeightKg } from '@/lib/weight';
import {
  detectSetPersonalRecords,
  getExerciseRecord,
  loadExercisePrBaselines,
  loadWorkoutComparison,
} from '@/modules/stats';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  parseField,
  type RepositoryDeps,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const CURL = '00000000-0000-4000-8000-000000000101';

describe('#256 the same weight in lbs is never a new record', () => {
  let db: AppDb;
  let clock: Date;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    clock = new Date('2026-12-01T17:00:00.000Z');
    let n = 0;
    deps = { db, now: () => clock, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    db.insert(exercises).values({ id: CURL, name: 'Bicep Curl (Dumbbell)', type: 'weight_reps' }).run();
  });

  function log(iso: string, weightKg: number, reps: number) {
    clock = new Date(iso);
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [CURL]);
    updateSet(deps, addSet(deps, getWorkoutView(db, id)!.exercises[0]!.id), { weightKg, reps }, true);
    clock = new Date(clock.getTime() + 45 * 60_000);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);
    return getWorkoutView(db, id)!;
  }

  const typed = () => parseField('weight', '45', 'lbs')!.weightKg!;
  const recordsFor = (reps: number) =>
    detectSetPersonalRecords(
      { setKind: 'normal', weightKg: typed(), reps, completedAt: new Date('2026-12-05T17:00:00.000Z') },
      loadExercisePrBaselines(db, USER, [CURL]).get(CURL),
    ).kinds;

  // 20.41 is what the server sends back; 20.412 is what older app versions stored and may still be on the phone.
  test.each([20.41, 20.412])('Given 45 lb × 8 stored as %d kg, when I log 45 lb × 8 again, then there is no record', (stored) => {
    log('2026-12-01T17:00:00.000Z', stored, 8);

    expect(recordsFor(8)).toEqual([]);
    const comparison = loadWorkoutComparison(db, USER, log('2026-12-05T17:00:00.000Z', typed(), 8));
    expect(comparison.prCount).toBe(0);
    expect(comparison.exercises[0]).toMatchObject({ direction: 'same', isTopWeightPr: false, isE1rmPr: false });
  });

  test.each([20.41, 20.412])('Given 45 lb × 8 stored as %d kg, when I log 45 lb × 9, then it is most reps at the weight, not top weight', (stored) => {
    log('2026-12-01T17:00:00.000Z', stored, 8);

    const kinds = recordsFor(9);
    expect(kinds).toContain('most_reps_at_weight');
    expect(kinds).not.toContain('top_weight');
  });

  test('Given an old set of 20.412 kg × 8 and a newer one of 20.41 kg × 9, when reading the record, then it is one weight with 9 reps', () => {
    log('2026-12-01T17:00:00.000Z', 20.412, 8);
    log('2026-12-05T17:00:00.000Z', 20.41, 9);

    expect(getExerciseRecord(db, USER, CURL)).toMatchObject({ heaviestKg: 20.41, heaviestReps: 9 });
  });

  test('Given weights with more than 2 decimals, when typed, then at most 2 decimals are stored', () => {
    expect(typed()).toBe(20.41);
    expect(parseField('weight', '20,4567', 'kg')).toEqual({ weightKg: 20.46 });
  });

  test('Given a third decimal of 5, when rounding, then it goes up like numeric(6, 2) on the server', () => {
    expect(roundWeightKg(20.415)).toBe(20.42);
    expect(roundWeightKg(1.005)).toBe(1.01);
  });
});
