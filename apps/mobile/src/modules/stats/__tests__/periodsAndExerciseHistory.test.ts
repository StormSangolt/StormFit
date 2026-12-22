import {
  estimateOneRepMax,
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

describe('Periods (#55)', () => {
  test('Given a 3-month and a short custom period, when resolving them, then buckets are weeks and days and the previous span lies right before', () => {
    const today = new Date(2026, 11, 12, 12, 0, 0); // Dec 12, 2026
    expect(resolveDateRange('3m', today).bucket).toBe('week'); // #114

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
  });
});
