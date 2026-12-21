import {
  buildTrendSeries,
  estimateOneRepMax,
  listLoggedExercises,
  previousDateRange,
  resolveDateRange,
  summarizeExerciseHistory,
} from '@/modules/stats';
import type { WorkoutView } from '@/modules/workout';

const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';

function makeWorkout(
  id: string,
  startedAt: Date,
  durationMin: number,
  exercises: {
    exerciseId: string;
    name: string;
    sets: { weightKg: number | null; reps: number | null; setKind?: 'normal' | 'warmup' | 'drop' | 'failure'; done?: boolean }[];
  }[],
): WorkoutView {
  return {
    id,
    userId: '00000000-0000-4000-8000-000000000001',
    routineId: null,
    title: null,
    notes: null,
    visibility: 'public',
    startedAt,
    endedAt: new Date(startedAt.getTime() + durationMin * 60 * 1000),
    exercises: exercises.map((e, eIdx) => ({
      id: `${id}-e${eIdx}`,
      exerciseId: e.exerciseId,
      name: e.name,
      type: 'weight_reps',
      position: eIdx,
      notes: null,
      defaultRestSec: 90,
      artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
      sets: e.sets.map((s, sIdx) => ({
        id: `${id}-e${eIdx}-s${sIdx}`,
        position: sIdx,
        setKind: s.setKind ?? 'normal',
        weightKg: s.weightKg,
        reps: s.reps,
        durationS: null,
        distanceM: null,
        completedAt: s.done === false ? null : startedAt,
      })),
    })),
  };
}

describe('Periods & Trend Series (#55, #56)', () => {
  test('Given workouts across multiple months, when building volume, sets, duration and workouts trends, then buckets and totals match', () => {
    const today = new Date(2026, 11, 12, 12, 0, 0); // Dec 12, 2026
    const wOct = makeWorkout('w1', new Date(2026, 9, 15, 17, 0), 50, [
      { exerciseId: SQUAT, name: 'Squat (Barbell)', sets: [{ weightKg: 100, reps: 5 }, { weightKg: 100, reps: 5 }] },
    ]);
    const wNov = makeWorkout('w2', new Date(2026, 10, 12, 17, 0), 60, [
      { exerciseId: SQUAT, name: 'Squat (Barbell)', sets: [{ weightKg: 110, reps: 5 }, { weightKg: 110, reps: 5 }, { weightKg: 60, reps: 8, setKind: 'warmup' }] },
    ]);
    const wDec = makeWorkout('w3', new Date(2026, 11, 10, 17, 0), 45, [
      { exerciseId: BENCH, name: 'Bench Press (Barbell)', sets: [{ weightKg: 80, reps: 10 }, { weightKg: 80, reps: 10 }] },
    ]);

    // 3m now resolves to week buckets (#114); month totals are still checked on the same window.
    expect(resolveDateRange('3m', today).bucket).toBe('week');
    const range3m = { ...resolveDateRange('3m', today), bucket: 'month' as const };

    const volSeries = buildTrendSeries([wOct, wNov, wDec], range3m, 'volume', 'nb');
    expect(volSeries.points.map((p) => p.value)).toEqual([1000, 1100, 1600]);
    expect(volSeries.deltaPct).toBe(45); // (1600 - 1100) / 1100 = 45%

    const setsSeries = buildTrendSeries([wOct, wNov, wDec], range3m, 'sets', 'nb');
    expect(setsSeries.points.map((p) => p.value)).toEqual([2, 2, 2]); // warmup excluded

    const durationSeries = buildTrendSeries([wOct, wNov, wDec], range3m, 'duration', 'nb');
    expect(durationSeries.points.map((p) => p.value)).toEqual([50, 60, 45]);

    const countSeries = buildTrendSeries([wOct, wNov, wDec], range3m, 'workouts', 'nb');
    expect(countSeries.points.map((p) => p.value)).toEqual([1, 1, 1]);

    // Custom short range (<= 35 days) picks day bucketing, and previousDateRange returns equal span right before.
    const customRange = resolveDateRange('custom', today, {
      customFrom: new Date(2026, 10, 15),
      customTo: new Date(2026, 11, 12),
    });
    expect(customRange.bucket).toBe('day');
    const prev = previousDateRange(customRange);
    expect(prev.to.getTime()).toBeLessThan(customRange.from.getTime());
  });
});

describe('Exercise History & Epley 1RM (#57)', () => {
  test('Given Squat 100 x 5, 110 x 3 and a 60 x 15 warmup, when opening Squat history, then best set, Epley 1RM (<= 12 reps), volumes and PR markers are accurate', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 5)).toBe(116.7);
    expect(estimateOneRepMax(110, 3)).toBe(121);
    expect(estimateOneRepMax(60, 15)).toBeNull(); // > 12 reps excluded

    const w1 = makeWorkout('w1', new Date(2026, 10, 20, 17, 0), 50, [
      {
        exerciseId: SQUAT,
        name: 'Squat (Barbell)',
        sets: [
          { weightKg: 60, reps: 15, setKind: 'warmup' },
          { weightKg: 100, reps: 5 },
          { weightKg: 100, reps: 5 },
        ],
      },
    ]);
    const w2 = makeWorkout('w2', new Date(2026, 11, 10, 17, 0), 55, [
      {
        exerciseId: SQUAT,
        name: 'Squat (Barbell)',
        sets: [
          { weightKg: 110, reps: 3 },
          { weightKg: 90, reps: 8 },
        ],
      },
      {
        exerciseId: BENCH,
        name: 'Bench Press (Barbell)',
        sets: [{ weightKg: 80, reps: 8 }],
      },
    ]);

    const squat = summarizeExerciseHistory([w1, w2], SQUAT)!;
    expect(squat.name).toBe('Squat (Barbell)');
    expect(squat.bestSet).toEqual({ weightKg: 110, reps: 3, date: w2.startedAt });
    expect(squat.bestE1rmKg).toBe(121); // 110 * (1 + 3/30) = 121
    expect(squat.bestSetVolumeKg).toBe(720); // 90 * 8
    expect(squat.bestSessionVolumeKg).toBe(1050); // 110*3 + 90*8 = 330 + 720 = 1050
    expect(squat.totalSessions).toBe(2);
    expect(squat.avgSetsPerSession).toBe(2);
    expect(squat.repDistribution).toEqual({ strengthPct: 75, hypertrophyPct: 25, endurancePct: 0 });
    expect(squat.sessions[0]!.workoutId).toBe('w2'); // newest first
    expect(squat.sessions[0]!.isPr).toBe(true);
    expect(squat.sessions[1]!.isPr).toBe(true);

    const byE1rm = listLoggedExercises([w1, w2], 'e1rm');
    expect(byE1rm.map((e) => e.exerciseId)).toEqual([SQUAT, BENCH]);
    expect(byE1rm[0]!.sparkline).toEqual([116.7, 121]);

    const byAz = listLoggedExercises([w1, w2], 'az');
    expect(byAz.map((e) => e.name)).toEqual(['Bench Press (Barbell)', 'Squat (Barbell)']);
  });
});
