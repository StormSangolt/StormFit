import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { loadWorkoutComparison } from '@/modules/stats';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
  updateSetKind,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const SQUAT = '00000000-0000-4000-8000-000000000101';
const BENCH = '00000000-0000-4000-8000-000000000102';

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('154 local workout comparison on finish', () => {
  let db: AppDb;
  let clock: Date;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    clock = new Date('2026-12-01T17:00:00.000Z');
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
      ])
      .run();
  });

  function logWorkout(
    userId: string,
    atIso: string,
    entries: { exerciseId: string; sets: { weightKg: number; reps: number; kind?: 'normal' | 'warmup' }[] }[],
  ): string {
    clock = new Date(atIso);
    const id = startEmptyWorkout(deps, userId);
    addExercisesToWorkout(
      deps,
      userId,
      id,
      entries.map((e) => e.exerciseId),
    );
    const view = getWorkoutView(db, id)!;
    entries.forEach((entry, idx) => {
      const weId = view.exercises[idx]!.id;
      for (const s of entry.sets) {
        const setId = addSet(deps, weId);
        if (s.kind === 'warmup') updateSetKind(deps, setId, 'warmup');
        updateSet(deps, setId, { weightKg: s.weightKg, reps: s.reps }, true);
      }
    });
    clock = new Date(clock.getTime() + 45 * 60_000);
    expect(finishWorkout(deps, userId, id).ok).toBe(true);
    return id;
  }

  test('Given a finished workout whose exercises were logged previously, when comparing locally, then total volume delta, new PRs, and progressed exercises are reported', () => {
    logWorkout(USER, '2026-12-01T17:00:00.000Z', [
      { exerciseId: SQUAT, sets: [{ weightKg: 100, reps: 5 }] }, // 500 kg
      { exerciseId: BENCH, sets: [{ weightKg: 80, reps: 5 }] }, // 400 kg
    ]);

    const latestId = logWorkout(USER, '2026-12-05T17:00:00.000Z', [
      {
        exerciseId: SQUAT,
        sets: [
          { weightKg: 60, reps: 5, kind: 'warmup' }, // ignored
          { weightKg: 105, reps: 5 }, // 525 kg -> up + top weight PR + e1RM PR + volume PR
        ],
      },
      { exerciseId: BENCH, sets: [{ weightKg: 80, reps: 5 }] }, // 400 kg -> same
    ]);

    const comparison = loadWorkoutComparison(db, USER, getWorkoutView(db, latestId)!);

    expect(comparison.currentVolumeKg).toBe(925);
    expect(comparison.previousComparableVolumeKg).toBe(900);
    expect(comparison.volumeDeltaKg).toBe(25);
    expect(comparison.volumeDeltaPct).toBe(3);
    expect(comparison.prCount).toBe(3);
    expect(comparison.progressedExercises.map((e) => e.exerciseId)).toEqual([SQUAT]);
    expect(comparison.exercises.find((e) => e.exerciseId === BENCH)?.direction).toBe('same');
  });

  test('Given a warmup that beats the record, when comparing locally, then it is a weight and e1RM record but volume counts working sets only (#145)', () => {
    logWorkout(USER, '2026-12-01T17:00:00.000Z', [
      { exerciseId: SQUAT, sets: [{ weightKg: 100, reps: 5 }] },
      { exerciseId: BENCH, sets: [{ weightKg: 80, reps: 5 }] },
    ]);
    const latestId = logWorkout(USER, '2026-12-05T17:00:00.000Z', [
      { exerciseId: SQUAT, sets: [{ weightKg: 110, reps: 5, kind: 'warmup' }, { weightKg: 100, reps: 5 }] },
      { exerciseId: BENCH, sets: [{ weightKg: 40, reps: 5, kind: 'warmup' }] }, // only a light warmup: left out
    ]);
    const laterId = logWorkout(USER, '2026-12-08T17:00:00.000Z', [
      { exerciseId: SQUAT, sets: [{ weightKg: 105, reps: 5 }] }, // below the warmup record
    ]);

    const latest = loadWorkoutComparison(db, USER, getWorkoutView(db, latestId)!);
    expect(latest.exercises).toHaveLength(1);
    expect(latest.exercises[0]).toMatchObject({
      exerciseId: SQUAT,
      currentVolumeKg: 500,
      volumeDeltaKg: 0,
      isTopWeightPr: true,
      isE1rmPr: true,
      isSessionVolumePr: false,
    });
    expect(latest.volumeDeltaKg).toBe(0);

    const later = loadWorkoutComparison(db, USER, getWorkoutView(db, laterId)!);
    expect(later.exercises[0]).toMatchObject({ previousTopWeightKg: 100, isTopWeightPr: false, isE1rmPr: false });
  });

  test('Given a first-ever workout with no prior history and another user’s workouts in SQLite, when comparing locally, then other users’ workouts are ignored and no false PRs or deltas are shown', () => {
    logWorkout(OTHER_USER, '2026-12-01T17:00:00.000Z', [
      { exerciseId: SQUAT, sets: [{ weightKg: 60, reps: 5 }] },
    ]);

    const firstId = logWorkout(USER, '2026-12-05T17:00:00.000Z', [
      { exerciseId: SQUAT, sets: [{ weightKg: 100, reps: 5 }] },
    ]);

    const comparison = loadWorkoutComparison(db, USER, getWorkoutView(db, firstId)!);

    expect(comparison.currentVolumeKg).toBe(500);
    expect(comparison.previousComparableVolumeKg).toBeNull();
    expect(comparison.volumeDeltaKg).toBeNull();
    expect(comparison.prCount).toBe(0);
    expect(comparison.progressedExercises).toEqual([]);
    expect(comparison.exercises[0]?.direction).toBe('new');
  });

  test('Given a later workout exists after the compared workout and sets use fractional kg, when comparing the older workout, then future sessions are ignored and 2-decimal volume precision is preserved', () => {
    logWorkout(USER, '2026-12-01T17:00:00.000Z', [
      { exerciseId: SQUAT, sets: [{ weightKg: 10.05, reps: 1 }] }, // 10.05 kg
    ]);
    const middleId = logWorkout(USER, '2026-12-03T17:00:00.000Z', [
      { exerciseId: SQUAT, sets: [{ weightKg: 10.1, reps: 1 }] }, // 10.1 kg (+0.05 kg)
    ]);
    // Future workout after middleId -> must NOT be treated as "previous" or all-time best for middleId.
    logWorkout(USER, '2026-12-10T17:00:00.000Z', [
      { exerciseId: SQUAT, sets: [{ weightKg: 200, reps: 5 }] },
    ]);

    const comparison = loadWorkoutComparison(db, USER, getWorkoutView(db, middleId)!);

    expect(comparison.currentVolumeKg).toBe(10.1);
    expect(comparison.previousComparableVolumeKg).toBe(10.05);
    expect(comparison.volumeDeltaKg).toBe(0.05);
    expect(comparison.prCount).toBe(2);
    expect(comparison.progressedExercises.map((e) => e.exerciseId)).toEqual([SQUAT]);
  });

  test('Given a workout owned by another user, when loading comparison for the current user, then an empty comparison is returned without mixing histories', () => {
    logWorkout(USER, '2026-12-01T17:00:00.000Z', [
      { exerciseId: SQUAT, sets: [{ weightKg: 80, reps: 5 }] },
    ]);
    const otherWorkoutId = logWorkout(OTHER_USER, '2026-12-05T17:00:00.000Z', [
      { exerciseId: SQUAT, sets: [{ weightKg: 140, reps: 5 }] },
    ]);

    const comparison = loadWorkoutComparison(db, USER, getWorkoutView(db, otherWorkoutId)!);

    expect(comparison).toEqual({
      currentVolumeKg: 0,
      previousComparableVolumeKg: null,
      volumeDeltaKg: null,
      volumeDeltaPct: null,
      exercises: [],
      progressedExercises: [],
      prCount: 0,
    });
  });
});
