import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { detectWorkoutPersonalRecords, loadExercisePrBaselines, summarizeExerciseHistory } from '@/modules/stats';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = '00000000-0000-4000-8000-000000000101';
const ASSISTED_PULL_UP = '00000000-0000-4000-8000-000000000102';

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('Assistance weight is not volume in records and exercise statistics (#293)', () => {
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
        { id: ASSISTED_PULL_UP, name: 'Assisted Pull Up', type: 'bodyweight_assisted' },
      ])
      .run();
  });

  function logFinishedWorkout(atIso: string, exerciseId: string, setEntries: { weightKg: number; reps: number }[]): string {
    clock = new Date(atIso);
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [exerciseId]);
    const weId = getWorkoutView(db, id)!.exercises[0]!.id;
    for (const entry of setEntries) {
      updateSet(deps, addSet(deps, weId), { weightKg: entry.weightKg, reps: entry.reps }, true);
    }
    clock = new Date(clock.getTime() + 45 * 60_000);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);
    return id;
  }

  test('Given earlier assisted sets, when loading PR baselines, then the assistance weight does not count as session volume', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', ASSISTED_PULL_UP, [{ weightKg: 30, reps: 8 }]);
    logFinishedWorkout('2026-12-01T18:00:00.000Z', SQUAT, [{ weightKg: 100, reps: 5 }]);

    const baselines = loadExercisePrBaselines(db, USER, [ASSISTED_PULL_UP, SQUAT]);

    expect(baselines.get(ASSISTED_PULL_UP)!.bestSessionVolumeKg).toBe(0);
    expect(baselines.get(SQUAT)!.bestSessionVolumeKg).toBe(500);
  });

  test('Given more assistance than last time, when detecting workout PRs, then no best_session_volume record is made for the assisted exercise', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', ASSISTED_PULL_UP, [{ weightKg: 30, reps: 8 }]);
    const latestId = logFinishedWorkout('2026-12-05T17:00:00.000Z', ASSISTED_PULL_UP, [{ weightKg: 40, reps: 8 }]);

    const baselines = loadExercisePrBaselines(db, USER, [ASSISTED_PULL_UP], { excludeWorkoutId: latestId });
    const records = detectWorkoutPersonalRecords(getWorkoutView(db, latestId)!, baselines);

    expect(records.some((r) => r.kind === 'best_session_volume')).toBe(false);
  });

  test('Given assisted and normal exercises, when summarizing exercise history, then the assisted one has 0 volume and the normal one is unchanged', () => {
    const assistedId = logFinishedWorkout('2026-12-01T17:00:00.000Z', ASSISTED_PULL_UP, [{ weightKg: 30, reps: 8 }]);
    const squatId = logFinishedWorkout('2026-12-02T17:00:00.000Z', SQUAT, [{ weightKg: 90, reps: 8 }]);
    const views = [getWorkoutView(db, assistedId)!, getWorkoutView(db, squatId)!];

    const assisted = summarizeExerciseHistory(views, ASSISTED_PULL_UP)!;
    expect(assisted.bestSetVolumeKg).toBe(0);
    expect(assisted.bestSessionVolumeKg).toBe(0);
    expect(assisted.sessions[0]!.sessionVolumeKg).toBe(0);
    expect(assisted.totalSessions).toBe(1);

    const squat = summarizeExerciseHistory(views, SQUAT)!;
    expect(squat.bestSetVolumeKg).toBe(720);
    expect(squat.bestSessionVolumeKg).toBe(720);
  });
});
