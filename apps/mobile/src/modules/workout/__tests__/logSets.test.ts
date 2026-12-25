import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, outbox } from '@/db/schema';
import {
  addExercisesToWorkout,
  addSet,
  deleteSet,
  WORKOUT_ERRORS,
  formatField,
  getWorkoutView,
  parseDecimal,
  parseDuration,
  parseField,
  planSetCommit,
  type RepositoryDeps,
  requiredFieldsFor,
  setFieldsFor,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const T0 = new Date('2026-12-10T17:00:00.000Z');
const T1 = new Date('2026-12-10T17:03:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.7 log sets', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;
  let workoutId: string;

  const squat = () => getWorkoutView(db, workoutId)!.exercises[0]!;

  beforeEach(async () => {
    db = await createTestDb();
    clock = T0;
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
    workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [SQUAT]);
  });

  it('Given squat with a set of 100 kg × 5, when I tap "+ Add set", then the new set is pre-filled with 100 kg × 5, and ticking it saves completed_at', () => {
    updateSet(deps, squat().sets[0]!.id, { weightKg: 100, reps: 5 });

    const newId = addSet(deps, squat().id);
    expect(squat().sets[1]).toMatchObject({ id: newId, position: 1, weightKg: 100, reps: 5, completedAt: null });

    clock = T1;
    updateSet(deps, newId, {}, true);
    expect(squat().sets[1]!.completedAt).toEqual(T1);
  });

  it('ticking with values saves both in one write, and unticking clears completed_at', () => {
    const id = squat().sets[0]!.id;
    updateSet(deps, id, { weightKg: 80, reps: 8 }, true);
    expect(squat().sets[0]).toMatchObject({ weightKg: 80, reps: 8, completedAt: T0 });

    updateSet(deps, id, {}, false);
    expect(squat().sets[0]!.completedAt).toBeNull();
  });

  it('deleting a set renumbers the rest and queues a delete for sync', () => {
    const first = squat().sets[0]!.id;
    const second = addSet(deps, squat().id);
    const third = addSet(deps, squat().id);

    deleteSet(deps, second);

    expect(squat().sets.map((s) => [s.id, s.position])).toEqual([
      [first, 0],
      [third, 1],
    ]);
    const deletes = db.select().from(outbox).where(eq(outbox.op, 'delete')).all();
    expect(deletes.map((d) => [d.entity, d.entityId])).toEqual([['workouts.sets', second]]);
  });

  it("Given an exercise with only one set, when I try to delete it, then it is kept (an exercise's last set cannot be deleted)", () => {
    const only = squat().sets[0]!.id;
    expect(deleteSet(deps, only)).toEqual({ ok: false, code: WORKOUT_ERRORS.lastSet.code });
    expect(squat().sets.map((s) => s.id)).toEqual([only]);
  });
});

describe('set fields per exercise type', () => {
  it('shows kg × reps for weight_reps and only time for duration', () => {
    expect(setFieldsFor('weight_reps')).toEqual(['weight', 'reps']);
    expect(setFieldsFor('duration')).toEqual(['duration']);
    expect(setFieldsFor('reps_only')).toEqual(['reps']);
    expect(setFieldsFor('distance_duration')).toEqual(['distanceKm', 'duration']);
  });

  it('parses Norwegian and English decimals and rejects garbage', () => {
    expect(parseDecimal('100,5')).toBe(100.5);
    expect(parseDecimal('100.5')).toBe(100.5);
    expect(parseDecimal('  ')).toBeNull();
    expect(parseDecimal('-5')).toBeUndefined();
    expect(parseDecimal('abc')).toBeUndefined();
  });

  it('parses durations as seconds, m:ss or h:mm:ss', () => {
    expect(parseDuration('90')).toBe(90);
    expect(parseDuration('1:30')).toBe(90);
    expect(parseDuration('1:02:03')).toBe(3723);
    expect(parseDuration('1:2:3:4')).toBeUndefined();
  });

  it('rejects fractional reps and converts km to metres', () => {
    expect(parseField('reps', '5,5')).toBeUndefined();
    expect(parseField('reps', '5')).toEqual({ reps: 5 });
    expect(parseField('distanceKm', '2,5')).toEqual({ distanceM: 2500 });
  });

  it('formats stored values back for the inputs', () => {
    const values = { weightKg: 102.5, reps: 5, durationS: 95, distanceM: 2500 };
    expect(formatField('weight', values, ',')).toBe('102,5');
    expect(formatField('duration', values, ',')).toBe('1:35');
    expect(formatField('distanceKm', values, '.')).toBe('2.5');
  });
});

describe('ticking a set with invalid input (review finding)', () => {
  it('Given "abc" in the kg field, when I tap ✓, then nothing is saved and the set is not completed', () => {
    expect(planSetCommit(['weight', 'reps'], ['abc', '5'], true)).toEqual({ kind: 'invalid', invalidFields: ['weight'] });
  });

  it('reports every invalid field', () => {
    expect(planSetCommit(['weight', 'reps'], ['-1', '5,5'], true)).toEqual({
      kind: 'invalid',
      invalidFields: ['weight', 'reps'],
    });
  });

  it('saves values and the tick together when the input is valid', () => {
    expect(planSetCommit(['weight', 'reps'], ['100,5', '5'], true)).toEqual({
      kind: 'save',
      values: { weightKg: 100.5, reps: 5 },
      completed: true,
    });
    expect(planSetCommit(['weight', 'reps'], ['', ''])).toEqual({ kind: 'save', values: { weightKg: null, reps: null } });
  });
});

describe('ticking needs the set filled in', () => {
  it('Given empty kg and reps, when I tap ✓, then the set is not ticked and both fields are marked', () => {
    expect(planSetCommit(['weight', 'reps'], ['', ''], true)).toEqual({ kind: 'missing', missingFields: ['weight', 'reps'] });
    expect(planSetCommit(['weight', 'reps'], ['100', ' '], true)).toEqual({ kind: 'missing', missingFields: ['reps'] });
  });

  it('lets extra weight stay empty on bodyweight exercises', () => {
    const fields = setFieldsFor('bodyweight_weighted');
    const required = requiredFieldsFor('bodyweight_weighted');
    expect(required).toEqual(['reps']);
    expect(planSetCommit(fields, ['', '12'], true, required)).toEqual({
      kind: 'save',
      values: { weightKg: null, reps: 12 },
      completed: true,
    });
  });

  it('still saves empty values without ticking, and unticking needs nothing', () => {
    expect(planSetCommit(['weight', 'reps'], ['', ''])).toMatchObject({ kind: 'save' });
    expect(planSetCommit(['weight', 'reps'], ['', ''], false)).toMatchObject({ kind: 'save', completed: false });
  });
});

describe('a ticked set keeps its required values', () => {
  it('Given a ticked set of 100 × 5, when I clear the reps and leave the field, then the set is no longer ticked (review finding)', async () => {
    const db = await createTestDb();
    const deps: RepositoryDeps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
    const workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [SQUAT]);
    const setId = getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]!.id;
    updateSet(deps, setId, { weightKg: 100, reps: 5 }, true);

    // Leaving the field saves without a tick change.
    updateSet(deps, setId, { reps: null });

    expect(getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]).toMatchObject({ weightKg: 100, reps: null, completedAt: null });
  });

  it('keeps the tick when an optional value is cleared', async () => {
    const db = await createTestDb();
    const deps: RepositoryDeps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Pull Up (Weighted)', type: 'bodyweight_weighted' }).run();
    const workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [SQUAT]);
    const setId = getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]!.id;
    updateSet(deps, setId, { weightKg: 10, reps: 8 }, true);

    updateSet(deps, setId, { weightKg: null });

    expect(getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]!.completedAt).toEqual(T0);
  });
});
