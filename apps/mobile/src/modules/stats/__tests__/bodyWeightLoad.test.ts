import { bodyMeasurements, exercises } from '@/db/schema';
import type { AppDb } from '@/db';
import { loadCalendarWorkouts, loadWeekSummary } from '@/modules/profile';
import {
  bucketTotals,
  detectWorkoutPersonalRecords,
  exerciseHistory,
  getExerciseProgress,
  getExerciseRecord,
  listExerciseRecords,
  loadExercisePrBaselines,
  loadExerciseRecordsSummary,
  loadExerciseTrends,
  loadLatestRecords,
  loadWorkoutComparison,
  loadWorkoutsInRange,
  personalRecordSetIds,
  summarizeExerciseHistory,
} from '@/modules/stats';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  summarizeWorkout,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { prNoticeForSetChange } from '@/wiring/livePersonalRecords';
import { getWorkout, startEmptyWorkout } from '@/test/workouts';

jest.mock('@/modules/auth', () => ({ useAuth: () => ({ session: null }) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/i18n', () => ({ LANGUAGE_CHOICES: ['system', 'nb', 'en'], setLanguage: jest.fn(), storedLanguageChoice: () => 'system' }));

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const PULL_UP = '00000000-0000-4000-8000-000000000101';
const ASSISTED = '00000000-0000-4000-8000-000000000102';
const BENCH = '00000000-0000-4000-8000-000000000103';

/** A local time in December 2026. */
const dec = (day: number, hour = 17, minute = 0) => new Date(2026, 11, day, hour, minute);

type LoggedSet = { weightKg?: number; reps: number };

describe('Body weight in volume and estimated 1RM (#59)', () => {
  let db: AppDb;
  let clock: Date;
  let deps: RepositoryDeps;
  let measurements: number;

  beforeEach(async () => {
    db = await createTestDb();
    let n = 0;
    measurements = 0;
    deps = { db, now: () => clock, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    db.insert(exercises)
      .values([
        { id: PULL_UP, name: 'Pull Up', type: 'bodyweight_weighted' },
        { id: ASSISTED, name: 'Assisted Pull Up', type: 'bodyweight_assisted' },
        { id: BENCH, name: 'Bench Press', type: 'weight_reps' },
      ])
      .run();
  });

  function weigh(measuredAt: Date, weightKg: number | null, userId = USER): void {
    const id = `00000000-0000-4000-9000-${String(++measurements).padStart(12, '0')}`;
    db.insert(bodyMeasurements).values({ id, userId, measuredAt, weightKg, updatedAt: measuredAt }).run();
  }

  function log(at: Date, plan: [string, LoggedSet[]][]): string {
    clock = at;
    const id = startEmptyWorkout(deps, USER);
    for (const [exerciseId, logged] of plan) {
      addExercisesToWorkout(deps, USER, id, [exerciseId]);
      const row = getWorkoutView(db, id)!.exercises.at(-1)!;
      for (const values of logged) {
        // A new set copies the one before, so a missing weight is cleared here.
        updateSet(deps, addSet(deps, row.id), { weightKg: null, ...values }, true);
      }
    }
    clock = new Date(at.getTime() + 45 * 60_000);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);
    return id;
  }

  const volumeOf = (id: string) => {
    const view = getWorkoutView(db, id)!;
    return summarizeWorkout(view, view.endedAt!).volumeKg;
  };
  const recordKinds = (id: string) => {
    const view = getWorkoutView(db, id)!;
    const baselines = loadExercisePrBaselines(db, USER, [PULL_UP, ASSISTED], { before: view.startedAt });
    return detectWorkoutPersonalRecords(view, baselines).map((r) => r.kind);
  };

  /** The PR marks of each set in the workout: live in the workout, and in the exercise's history. */
  const marks = (id: string) => {
    const view = getWorkoutView(db, id)!;
    const live = personalRecordSetIds(view, loadExercisePrBaselines(db, USER, [PULL_UP], { before: view.startedAt }));
    const rows = exerciseHistory(loadWorkoutsInRange(db, USER, { from: dec(1), to: dec(31) }), PULL_UP);
    return {
      live: view.exercises.flatMap((e) => e.sets.map((s) => live.has(s.id))),
      history: rows.find((r) => r.workoutId === id)!.sets.map((s) => s.isPr),
    };
  };
  const isE1rmPr = (id: string) => loadWorkoutComparison(db, USER, getWorkoutView(db, id)!).exercises[0]!.isE1rmPr;

  test('Given 78 kg logged on 10 December, when pull-ups +10 kg × 5 are logged that day or later, then the set counts as 88 kg × 5 in volume and 1RM', () => {
    weigh(dec(10, 12), 78);
    const morning = log(dec(10, 7), [[PULL_UP, [{ weightKg: 10, reps: 5 }]]]);
    const later = log(dec(14), [[PULL_UP, [{ weightKg: 10, reps: 5 }]]]);

    expect([volumeOf(morning), volumeOf(later)]).toEqual([440, 440]);
    // Epley: 88 × (1 + 5 / 30) = 102.7
    expect(loadExerciseRecordsSummary(db, USER, PULL_UP)).toMatchObject({
      bestSet: { weightKg: 10, reps: 5 },
      bestE1rmKg: 102.7,
      e1rmBodyWeightKg: 78,
      bestSetVolumeKg: 440,
      bestSessionVolumeKg: 440,
    });
  });

  test('Given pull-ups without extra weight, when they are counted, then the set counts as body weight alone', () => {
    weigh(dec(10, 12), 78);
    const id = log(dec(10), [[PULL_UP, [{ reps: 10 }]]]);

    expect(volumeOf(id)).toBe(780);
    expect(loadExerciseRecordsSummary(db, USER, PULL_UP)).toMatchObject({ bestSet: null, bestE1rmKg: 104, bestSetVolumeKg: 780 });
    expect(listExerciseRecords(db, USER)[0]).toMatchObject({ heaviestKg: null, mostReps: 10, bestE1rmKg: 104 });
  });

  test('Given an exercise with only body weight sets, when its stats are opened, then the record has a 1RM and no heaviest weight', () => {
    weigh(dec(9, 12), 78);
    log(dec(10), [[PULL_UP, [{ reps: 10 }]]]);
    log(dec(12), [[PULL_UP, [{ reps: 8 }]]]);

    expect(getExerciseRecord(db, USER, PULL_UP)).toEqual({
      exerciseId: PULL_UP,
      name: 'Pull Up',
      heaviestKg: null,
      heaviestReps: null,
      bestE1rmKg: 104,
      e1rmBodyWeightKg: 78,
      workouts: 2,
      lastPerformedAt: dec(12),
    });
    expect(getExerciseProgress(db, USER, PULL_UP).map((p) => p.bestE1rmKg)).toEqual([104, 98.8]);
  });

  test('Given an assisted exercise with 20 kg help, when it is counted, then it gives volume for 58 kg, never below 0, and no records', () => {
    weigh(dec(9, 12), 78);
    log(dec(10), [[ASSISTED, [{ weightKg: 30, reps: 5 }]]]);
    const id = log(dec(11), [[ASSISTED, [{ weightKg: 20, reps: 10 }]]]);
    const tooMuchHelp = log(dec(12), [[ASSISTED, [{ weightKg: 100, reps: 10 }]]]);

    expect(volumeOf(id)).toBe(580);
    expect(volumeOf(tooMuchHelp)).toBe(0);
    const view = getWorkoutView(db, id)!;
    const baselines = loadExercisePrBaselines(db, USER, [ASSISTED], { before: view.startedAt });
    expect(personalRecordSetIds(view, baselines).size).toBe(0);
    expect(detectWorkoutPersonalRecords(view, baselines).map((r) => r.kind)).not.toContain('best_session_volume');
    expect(loadLatestRecords(db, USER)).toEqual([]);
    expect(loadExerciseRecordsSummary(db, USER, ASSISTED)).toBeNull();
    expect(listExerciseRecords(db, USER)[0]!.bestE1rmKg).toBeNull();
    // The finish sheet compares the volume (580 against 240), without calling it a record.
    expect(loadWorkoutComparison(db, USER, view)).toMatchObject({ currentVolumeKg: 580, volumeDeltaKg: 340, prCount: 0 });
  });

  test('Given a gain in body weight, when the same sets are logged, then there is no record for heaviest weight or most reps', () => {
    weigh(dec(9, 12), 78);
    log(dec(10), [[PULL_UP, [{ weightKg: 10, reps: 5 }, { reps: 8 }]]]);
    weigh(dec(12, 12), 82);
    const id = log(dec(14), [[PULL_UP, [{ weightKg: 10, reps: 5 }, { reps: 8 }]]]);

    const kinds = recordKinds(id);
    expect(kinds).not.toContain('top_weight');
    expect(kinds).not.toContain('most_reps_at_weight');
    expect(kinds).not.toContain('most_reps_without_weight');
    // The total load did go up, but nothing was done better in the set itself.
    expect(kinds).not.toContain('best_e1rm');
    expect(loadWorkoutComparison(db, USER, getWorkoutView(db, id)!).exercises[0]).toMatchObject({
      isTopWeightPr: false,
      isE1rmPr: false,
    });
  });

  test('Given only sets without extra weight before, when the first set with extra weight is logged, then it is a 1RM record but not a heaviest weight', () => {
    weigh(dec(9, 12), 78);
    log(dec(10), [[PULL_UP, [{ reps: 5 }]]]);
    const id = log(dec(14), [[PULL_UP, [{ weightKg: 10, reps: 5 }]]]);

    expect(recordKinds(id)).toEqual(['best_e1rm', 'best_session_volume']);
    const views = loadWorkoutsInRange(db, USER, { from: dec(1), to: dec(31) });
    expect(exerciseHistory(views, PULL_UP).map((r) => r.sets[0]!.isPr)).toEqual([true, false]);
    expect(loadLatestRecords(db, USER)).toMatchObject([{ kind: 'best_e1rm', value: 102.7 }]);
  });

  test('Given only weighted history, when 0 kg × 15 and 0 kg × 12 are logged in one workout, then the workout and the history mark the same sets (#223)', () => {
    weigh(dec(9, 12), 78);
    log(dec(10), [[PULL_UP, [{ weightKg: 10, reps: 5 }]]]);
    const id = log(dec(14), [[PULL_UP, [{ weightKg: 0, reps: 15 }, { weightKg: 0, reps: 12 }]]]);

    // 78 × 12 is a higher 1RM (109.2) than 88 × 5 (102.7); 15 reps give no estimate.
    expect(marks(id)).toEqual({ live: [false, true], history: [false, true] });
  });

  test('Given an earlier set above 12 reps, when a set gives a better 1RM, then it is a 1RM record (#223)', () => {
    weigh(dec(9, 12), 78);
    log(dec(10), [[PULL_UP, [{ weightKg: 10, reps: 5 }, { weightKg: 10, reps: 15 }]]]);
    const id = log(dec(14), [[PULL_UP, [{ weightKg: 10, reps: 8 }]]]);

    expect(recordKinds(id)).toContain('best_e1rm');
    expect(marks(id)).toEqual({ live: [true], history: [true] });
    expect(isE1rmPr(id)).toBe(true);
  });

  test('Given a gain in body weight and no earlier set with as many reps, when the set is weaker at the same body weight, then it is no 1RM record (#223)', () => {
    weigh(dec(9, 12), 78);
    log(dec(10), [[PULL_UP, [{ weightKg: 10, reps: 5 }]]]);
    weigh(dec(12, 12), 82);
    // 87 × 6 = 104.4 beats the old 102.7, but +10 kg × 5 at 82 kg would be 107.3.
    const id = log(dec(14), [[PULL_UP, [{ weightKg: 5, reps: 6 }]]]);

    expect(recordKinds(id)).not.toContain('best_e1rm');
    expect(marks(id)).toEqual({ live: [false], history: [false] });
    expect(isE1rmPr(id)).toBe(false);
  });

  test('Given a 1RM that only body weight raised, when a better set is logged at a lower body weight, then it is a 1RM record everywhere (#223)', () => {
    weigh(dec(9, 12), 78);
    log(dec(10), [[PULL_UP, [{ weightKg: 10, reps: 5 }]]]);
    weigh(dec(11, 12), 90);
    const heavier = log(dec(12), [[PULL_UP, [{ weightKg: 10, reps: 5 }]]]);
    weigh(dec(13, 12), 80);
    const better = log(dec(14), [[PULL_UP, [{ weightKg: 10, reps: 6 }]]]);

    expect(recordKinds(heavier)).not.toContain('best_e1rm');
    // 90 × 6 = 108: below the 116.7 from 90 kg body weight, above the 102.7 that was the record.
    const view = getWorkoutView(db, better)!;
    const baselines = loadExercisePrBaselines(db, USER, [PULL_UP], { before: view.startedAt });
    expect(detectWorkoutPersonalRecords(view, baselines).find((r) => r.kind === 'best_e1rm')).toMatchObject({
      value: 108,
      previousValue: 102.7,
    });
    expect(isE1rmPr(better)).toBe(true);
  });

  test('Given a set that is a record in both reps and 1RM, when it is shown, then the notice and the latest records name the same kind (#223)', () => {
    log(dec(10), [[BENCH, [{ weightKg: 80, reps: 5 }]]]);
    const id = log(dec(14), [[BENCH, [{ weightKg: 80, reps: 6 }]]]);
    const view = getWorkoutView(db, id)!;
    const set = view.exercises[0]!.sets[0]!;
    const before = { ...view, exercises: view.exercises.map((e) => ({ ...e, sets: [{ ...set, completedAt: null }] })) };
    const baselines = loadExercisePrBaselines(db, USER, [BENCH], { before: view.startedAt });

    expect(prNoticeForSetChange(before, baselines, set.id, {}, true, dec(14))?.kind).toBe('most_reps_at_weight');
    expect(loadLatestRecords(db, USER)[0]?.kind).toBe('most_reps_at_weight');
  });

  test('Given a workout older than the first measurement, when it is counted, then the first measurement after it is used', () => {
    weigh(dec(15, 12), 90);
    weigh(dec(10, 12), 78);
    const id = log(dec(1), [[PULL_UP, [{ reps: 10 }]]]);
    expect(volumeOf(id)).toBe(780);
  });

  test('Given measurements around the workout day, when the body weight is picked, then the local day decides and other rows are ignored', () => {
    weigh(dec(9, 12), 77);
    weigh(dec(10, 23, 59), 78);
    weigh(dec(11, 0, 0), 79);
    weigh(dec(10, 13), null);
    weigh(dec(10, 13), 120, OTHER);
    const late = log(dec(10, 23, 30), [[PULL_UP, [{ reps: 10 }]]]);
    const early = log(dec(10, 0, 5), [[PULL_UP, [{ reps: 10 }]]]);
    const nextDay = log(dec(11, 0, 5), [[PULL_UP, [{ reps: 10 }]]]);
    expect([late, early, nextDay].map((id) => getWorkoutView(db, id)!.bodyWeightKg)).toEqual([78, 78, 79]);
    expect(getWorkout(db, late)).not.toHaveProperty('bodyWeightKg');
  });

  test('Given no body weight, when everything is counted, then it is as before', () => {
    const first = log(dec(10), [[PULL_UP, [{ weightKg: 10, reps: 5 }, { reps: 8 }]], [ASSISTED, [{ weightKg: 20, reps: 10 }]]]);
    const second = log(dec(12), [[PULL_UP, [{ weightKg: 12, reps: 5 }, { reps: 9 }]], [ASSISTED, [{ weightKg: 10, reps: 10 }]]]);

    expect([volumeOf(first), volumeOf(second)]).toEqual([50, 60]);
    expect(loadCalendarWorkouts(db, USER).map((w) => w.volumeKg)).toEqual([60, 50]);
    expect(loadExerciseRecordsSummary(db, USER, PULL_UP)).toMatchObject({ bestE1rmKg: 14, e1rmBodyWeightKg: null, bestSessionVolumeKg: 60 });
    const view = getWorkoutView(db, second)!;
    const pullUps = detectWorkoutPersonalRecords(
      view,
      loadExercisePrBaselines(db, USER, [PULL_UP], { before: view.startedAt }),
    ).filter((r) => r.exerciseId === PULL_UP);
    expect(pullUps.map((r) => r.kind)).toEqual(['top_weight', 'best_e1rm', 'most_reps_without_weight', 'best_session_volume']);
    expect(loadWorkoutComparison(db, USER, view).exercises.map((e) => e.exerciseId)).toEqual([PULL_UP]);
  });

  test('Given the same workout, when every screen counts it, then all show the same volume and 1RM', () => {
    weigh(dec(9, 12), 78.4);
    log(dec(8), [[PULL_UP, [{ reps: 6 }]]]);
    const id = log(dec(10), [
      [PULL_UP, [{ weightKg: 12.5, reps: 5 }, { reps: 11 }]],
      [ASSISTED, [{ weightKg: 20, reps: 10 }]],
      [BENCH, [{ weightKg: 80, reps: 5 }]],
    ]);
    const expected = 2300.9; // 90.9 × 5 + 78.4 × 11 + 58.4 × 10 + 80 × 5

    const range = { from: dec(10, 0), to: dec(10, 23), bucket: 'day' as const };
    const views = loadWorkoutsInRange(db, USER, range);
    expect(volumeOf(id)).toBe(expected);
    expect(loadCalendarWorkouts(db, USER)[0]!.volumeKg).toBe(expected);
    expect(bucketTotals(views, range, 'volume')[0]!.value).toBe(expected);
    expect(loadWorkoutComparison(db, USER, getWorkoutView(db, id)!).currentVolumeKg).toBe(expected);
    const week = loadWeekSummary(db, USER, dec(10));
    expect(week.totalVolumeKg).toBeCloseTo(expected + 78.4 * 6, 2);

    const all = loadWorkoutsInRange(db, USER, { from: dec(1), to: dec(31) });
    const { bestE1rmKg, bestSessionVolumeKg, bestSetVolumeKg } = summarizeExerciseHistory(all, PULL_UP)!;
    expect(loadExerciseRecordsSummary(db, USER, PULL_UP)).toMatchObject({ bestE1rmKg, bestSessionVolumeKg, bestSetVolumeKg });
    expect(getExerciseRecord(db, USER, PULL_UP)).toMatchObject({ heaviestKg: 12.5, heaviestReps: 5, bestE1rmKg, workouts: 2 });
    expect(listExerciseRecords(db, USER).find((e) => e.exerciseId === PULL_UP)!.bestE1rmKg).toBe(bestE1rmKg);
    expect(getExerciseProgress(db, USER, PULL_UP).map((p) => [p.heaviestKg, p.bestE1rmKg])).toEqual([
      [null, 94.1],
      [12.5, bestE1rmKg],
    ]);
    expect(loadExerciseTrends(db, USER).get(PULL_UP)!.map((p) => p.e1rmKg)).toEqual([94.1, bestE1rmKg]);
    expect(loadExercisePrBaselines(db, USER, [PULL_UP]).get(PULL_UP)).toMatchObject({ bestE1rmKg, bestSessionVolumeKg });
  });
});
