import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import {
  detectSetPersonalRecords,
  detectWorkoutPersonalRecords,
  loadExercisePrBaselines,
} from '@/modules/stats';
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

describe('120 personal records detection', () => {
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

  function logFinishedWorkout(
    userId: string,
    atIso: string,
    exerciseId: string,
    setEntries: { weightKg: number; reps: number; kind?: 'normal' | 'warmup' }[],
  ): string {
    clock = new Date(atIso);
    const id = startEmptyWorkout(deps, userId);
    addExercisesToWorkout(deps, userId, id, [exerciseId]);
    const weId = getWorkoutView(db, id)!.exercises[0]!.id;
    for (const entry of setEntries) {
      const setId = addSet(deps, weId);
      if (entry.kind === 'warmup') updateSetKind(deps, setId, 'warmup');
      updateSet(deps, setId, { weightKg: entry.weightKg, reps: entry.reps }, true);
    }
    clock = new Date(clock.getTime() + 45 * 60_000);
    expect(finishWorkout(deps, userId, id).ok).toBe(true);
    return id;
  }

  test('Given best squat is 100 x 5, when completing a working set of 105 x 3, then it is marked as a top-weight PR', () => {
    logFinishedWorkout(USER, '2026-12-01T17:00:00.000Z', SQUAT, [{ weightKg: 100, reps: 5 }]);

    const baselines = loadExercisePrBaselines(db, USER, [SQUAT]);
    const live = detectSetPersonalRecords(
      { setKind: 'normal', weightKg: 105, reps: 3, completedAt: new Date('2026-12-05T17:10:00.000Z') },
      baselines.get(SQUAT),
    );

    expect(live.kinds).toEqual(['top_weight']);
    expect(live.e1rmKg).toBe(115.5);
  });

  test('Given prior sets at 100 x 5, when completing 100 x 7, then most_reps_at_weight and best_e1rm PRs are detected', () => {
    logFinishedWorkout(USER, '2026-12-01T17:00:00.000Z', SQUAT, [{ weightKg: 100, reps: 5 }]);

    const baselines = loadExercisePrBaselines(db, USER, [SQUAT]);
    const live = detectSetPersonalRecords(
      { setKind: 'normal', weightKg: 100, reps: 7, completedAt: new Date('2026-12-05T17:10:00.000Z') },
      baselines.get(SQUAT),
    );

    expect(live.kinds).toEqual(['most_reps_at_weight', 'best_e1rm']);
  });

  test('Given a warmup set that beats the record, when checking for PRs, then it is a PR and later sets are measured against it (#145)', () => {
    logFinishedWorkout(USER, '2026-12-01T17:00:00.000Z', SQUAT, [{ weightKg: 100, reps: 5 }]);

    const baselines = loadExercisePrBaselines(db, USER, [SQUAT]);
    const warmupCheck = detectSetPersonalRecords(
      { setKind: 'warmup', weightKg: 120, reps: 5, completedAt: new Date('2026-12-05T17:10:00.000Z') },
      baselines.get(SQUAT),
    );

    expect(warmupCheck.kinds).toEqual(['top_weight', 'best_e1rm']);
    const later = detectSetPersonalRecords(
      { setKind: 'normal', weightKg: 110, reps: 5, completedAt: new Date('2026-12-05T17:20:00.000Z') },
      warmupCheck.nextBaseline,
    );
    expect(later.kinds).toEqual([]);
  });

  test('Given a warmup record in an earlier session, when loading baselines, then weight and e1RM include it but session volume does not (#145)', () => {
    logFinishedWorkout(USER, '2026-12-01T17:00:00.000Z', SQUAT, [
      { weightKg: 120, reps: 5, kind: 'warmup' },
      { weightKg: 100, reps: 5 },
    ]);

    expect(loadExercisePrBaselines(db, USER, [SQUAT]).get(SQUAT)).toMatchObject({
      hasHistory: true,
      bestWeightKg: 120,
      bestE1rmKg: 140,
      bestSessionVolumeKg: 500,
    });

    // A big warmup on top of the same working volume is no volume record.
    const nextId = logFinishedWorkout(USER, '2026-12-05T17:00:00.000Z', SQUAT, [
      { weightKg: 60, reps: 10, kind: 'warmup' },
      { weightKg: 100, reps: 5 },
    ]);
    const baselines = loadExercisePrBaselines(db, USER, [SQUAT], { excludeWorkoutId: nextId });
    expect(detectWorkoutPersonalRecords(getWorkoutView(db, nextId)!, baselines)).toEqual([]);
  });

  test('Given another user has heavier workouts, when loading PR baselines for the current user, then other users’ sets are excluded', () => {
    logFinishedWorkout(USER, '2026-12-01T17:00:00.000Z', BENCH, [{ weightKg: 80, reps: 5 }]);
    logFinishedWorkout(OTHER_USER, '2026-12-02T17:00:00.000Z', BENCH, [{ weightKg: 150, reps: 5 }]);

    const baselines = loadExercisePrBaselines(db, USER, [BENCH]);
    expect(baselines.get(BENCH)?.bestWeightKg).toBe(80);

    const live = detectSetPersonalRecords(
      { setKind: 'normal', weightKg: 85, reps: 5, completedAt: new Date('2026-12-05T17:10:00.000Z') },
      baselines.get(BENCH),
    );
    expect(live.kinds).toEqual(['top_weight', 'best_e1rm']);
  });

  test('Given a finished workout exceeding prior session volume and weight, when detecting workout PRs, then set PRs and best_session_volume are returned without mutating baselines', () => {
    logFinishedWorkout(USER, '2026-12-01T17:00:00.000Z', SQUAT, [
      { weightKg: 100, reps: 5 }, // 500 kg volume
    ]);
    const latestId = logFinishedWorkout(USER, '2026-12-05T17:00:00.000Z', SQUAT, [
      { weightKg: 105, reps: 5 }, // 525 kg -> top_weight + best_e1rm
      { weightKg: 100, reps: 6 }, // 600 kg -> most_reps_at_weight; total session volume 1125 > 500
    ]);

    const latest = getWorkoutView(db, latestId)!;
    const baselines = loadExercisePrBaselines(db, USER, [SQUAT], { excludeWorkoutId: latestId });
    const records = detectWorkoutPersonalRecords(latest, baselines);

    expect(records.map((r) => r.kind)).toEqual([
      'top_weight',
      'best_e1rm',
      'most_reps_at_weight',
      'best_session_volume',
    ]);
    expect(records.find((r) => r.kind === 'best_session_volume')).toMatchObject({
      exerciseId: SQUAT,
      value: 1125,
      previousValue: 500,
    });
  });

  test('Given an exercise logged for the very first time, when detecting PRs, then no false PRs are emitted', () => {
    const firstId = logFinishedWorkout(USER, '2026-12-01T17:00:00.000Z', BENCH, [{ weightKg: 80, reps: 8 }]);
    const first = getWorkoutView(db, firstId)!;
    const baselines = loadExercisePrBaselines(db, USER, [BENCH], { excludeWorkoutId: firstId });

    expect(baselines.get(BENCH)?.hasHistory).toBe(false);
    expect(detectWorkoutPersonalRecords(first, baselines)).toEqual([]);
  });

  test('Given two sets at a new top weight (105 x 3 then 105 x 4) in one workout, when advancing the baseline, then top_weight is only flagged once and the second set flags most_reps_at_weight and best_e1rm', () => {
    logFinishedWorkout(USER, '2026-12-01T17:00:00.000Z', SQUAT, [{ weightKg: 100, reps: 5 }]);

    const baseline = loadExercisePrBaselines(db, USER, [SQUAT]).get(SQUAT);
    const first = detectSetPersonalRecords(
      { setKind: 'normal', weightKg: 105, reps: 3, completedAt: new Date('2026-12-05T17:10:00.000Z') },
      baseline,
    );
    expect(first.kinds).toEqual(['top_weight']);

    const second = detectSetPersonalRecords(
      { setKind: 'normal', weightKg: 105, reps: 4, completedAt: new Date('2026-12-05T17:15:00.000Z') },
      first.nextBaseline,
    );
    expect(second.kinds).toEqual(['most_reps_at_weight', 'best_e1rm']);
  });

  test('Given prior history only contains >12-rep sets (no prior e1RM), when logging two <=12-rep sets in a workout, then the first initializes e1RM and the second triggers best_e1rm', () => {
    logFinishedWorkout(USER, '2026-12-01T17:00:00.000Z', BENCH, [{ weightKg: 60, reps: 15 }]);
    const latestId = logFinishedWorkout(USER, '2026-12-05T17:00:00.000Z', BENCH, [
      { weightKg: 80, reps: 5 }, // initializes e1RM = 93.3, flags top_weight
      { weightKg: 80, reps: 8 }, // beats 93.3 -> flags most_reps_at_weight + best_e1rm
    ]);

    const baselines = loadExercisePrBaselines(db, USER, [BENCH], { excludeWorkoutId: latestId });
    expect(baselines.get(BENCH)?.bestE1rmKg).toBeNull();

    const records = detectWorkoutPersonalRecords(getWorkoutView(db, latestId)!, baselines);
    expect(records.map((r) => r.kind)).toEqual(['top_weight', 'most_reps_at_weight', 'best_e1rm', 'best_session_volume']);
  });
});
