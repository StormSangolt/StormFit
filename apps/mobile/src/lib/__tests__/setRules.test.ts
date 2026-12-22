import { and, count, eq } from 'drizzle-orm';

import { exercises, type ExerciseType, type SetKind, sets, workoutExercises, workouts } from '@/db/schema';
import { isRecordSet, isWorkingSet, loadKg, recordSetSql, setNumbers, volumeSumSql, workingSetSql } from '@/lib/setRules';
import { createTestDb } from '@/test/createTestDb';

const WORKOUT = '00000000-0000-4000-8000-000000000001';
const AT = new Date('2026-12-10T17:00:00.000Z');

const CASES: { type: ExerciseType; setKind: SetKind; completedAt: Date | null; weightKg: number | null; reps: number | null }[] = [
  { type: 'weight_reps', setKind: 'normal', completedAt: AT, weightKg: 100, reps: 5 },
  { type: 'weight_reps', setKind: 'drop', completedAt: AT, weightKg: 60, reps: 10 },
  { type: 'weight_reps', setKind: 'failure', completedAt: AT, weightKg: 50, reps: 8 },
  { type: 'weight_reps', setKind: 'warmup', completedAt: AT, weightKg: 40, reps: 10 },
  { type: 'weight_reps', setKind: 'normal', completedAt: null, weightKg: 100, reps: 5 },
  { type: 'weight_reps', setKind: 'normal', completedAt: AT, weightKg: null, reps: 12 },
  { type: 'bodyweight_assisted', setKind: 'normal', completedAt: AT, weightKg: 30, reps: 8 },
  { type: 'bodyweight_assisted', setKind: 'warmup', completedAt: AT, weightKg: 40, reps: 8 },
];

const id = (group: number, n: number) => `00000000-0000-4000-8${group}00-${String(n).padStart(12, '0')}`;

describe('shared set rules', () => {
  test('Given every kind of set, when counted in JS and in SQL, then both give the same working sets, volume and record sets', async () => {
    const db = await createTestDb();
    db.insert(workouts).values({ id: WORKOUT, userId: WORKOUT, startedAt: AT, endedAt: AT, updatedAt: AT }).run();
    CASES.forEach(({ type, ...set }, n) => {
      db.insert(exercises).values({ id: id(1, n), name: `Exercise ${n}`, type }).run();
      db.insert(workoutExercises)
        .values({ id: id(2, n), workoutId: WORKOUT, exerciseId: id(1, n), position: n, updatedAt: AT })
        .run();
      db.insert(sets).values({ id: id(3, n), workoutExerciseId: id(2, n), position: 0, updatedAt: AT, ...set }).run();
    });

    const inSql = db
      .select({ workingSets: count(), volumeKg: volumeSumSql })
      .from(sets)
      .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
      .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
      .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
      .where(and(eq(workoutExercises.workoutId, WORKOUT), workingSetSql))
      .get();

    const working = CASES.filter(isWorkingSet);
    const volumeKg = working.reduce((sum, s) => sum + (loadKg(s.type, s.weightKg, null) ?? 0) * (s.reps ?? 0), 0);
    expect({ workingSets: working.length, volumeKg }).toEqual({ workingSets: 5, volumeKg: 1500 });
    expect(inSql).toEqual({ workingSets: 5, volumeKg: 1500 });

    const records = db
      .select({ exerciseId: workoutExercises.exerciseId })
      .from(sets)
      .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
      .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
      .where(recordSetSql)
      .all();
    // Warmups count for records (#145), but not on assisted exercises.
    const expected = CASES.flatMap((s, n) => (isRecordSet(s, s.type) ? [id(1, n)] : []));
    expect(expected).toEqual([0, 1, 2, 3, 5, 6].map((n) => id(1, n)));
    expect(records.map((r) => r.exerciseId).sort()).toEqual(expected);
  });

  test('Given warmups among the sets, when numbering them, then warmups get 0 and do not advance the count', () => {
    const kinds: SetKind[] = ['warmup', 'normal', 'warmup', 'drop', 'failure'];
    expect(setNumbers(kinds.map((setKind) => ({ setKind })))).toEqual([0, 1, 0, 2, 3]);
  });
});
