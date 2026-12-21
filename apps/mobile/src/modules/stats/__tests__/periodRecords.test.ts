import { estimateOneRepMax, recordsForPeriod } from '@/modules/stats';
import type { WorkoutView } from '@/modules/workout';

const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const ASSISTED = 'f0000000-0000-4000-8000-000000000002';

interface TestSet {
  weightKg: number | null;
  reps: number | null;
  setKind?: 'normal' | 'warmup' | 'drop' | 'failure';
  done?: boolean;
}

function makeWorkout(
  id: string,
  startedAt: Date,
  exercises: {
    exerciseId: string;
    name: string;
    type?: 'weight_reps' | 'bodyweight_assisted';
    sets: TestSet[];
  }[],
  ended = true,
): WorkoutView {
  return {
    id,
    userId: '00000000-0000-4000-8000-000000000001',
    routineId: null,
    title: null,
    notes: null,
    visibility: 'public',
    startedAt,
    endedAt: ended ? new Date(startedAt.getTime() + 60 * 60 * 1000) : null,
    exercises: exercises.map((e, eIdx) => ({
      id: `${id}-e${eIdx}`,
      exerciseId: e.exerciseId,
      name: e.name,
      type: e.type ?? 'weight_reps',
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

describe('Period records (#333)', () => {
  test('Given a 120 kg squat last year and 110 kg this year, when requesting year and all, then year gives 110 and all gives 120', () => {
    const workouts = [
      makeWorkout('w-last-year', new Date(2025, 11, 10, 17, 0), [
        { exerciseId: SQUAT, name: 'Knebøy', sets: [{ weightKg: 120, reps: 1 }] },
      ]),
      makeWorkout('w-this-year', new Date(2026, 10, 12, 17, 0), [
        { exerciseId: SQUAT, name: 'Knebøy', sets: [{ weightKg: 110, reps: 1 }] },
      ]),
    ];
    const today = new Date(2026, 11, 15, 12, 0);

    expect(recordsForPeriod(workouts, SQUAT, 'year', today).topWeightKg).toBe(110);
    expect(recordsForPeriod(workouts, SQUAT, 'all', today).topWeightKg).toBe(120);
  });

  test('Given working sets, when requesting records, then top weight, most reps at a weight, best e1RM and best session volume are computed', () => {
    const workouts = [
      makeWorkout('w1', new Date(2026, 11, 8, 17, 0), [
        {
          exerciseId: SQUAT,
          name: 'Knebøy',
          sets: [
            { weightKg: 100, reps: 5 },
            { weightKg: 110, reps: 3 },
            { weightKg: 100, reps: 8 },
          ],
        },
      ]),
    ];

    const records = recordsForPeriod(workouts, SQUAT, 'week', new Date(2026, 11, 9, 12, 0));

    expect(records.topWeightKg).toBe(110);
    expect(records.mostRepsAtWeight).toEqual({ weightKg: 100, reps: 8 });
    expect(records.bestE1rmKg).toBe(estimateOneRepMax(100, 8));
    expect(records.bestSessionVolumeKg).toBe(5 * 100 + 3 * 110 + 8 * 100);
  });

  test('Given a warmup record, assisted exercises, unticked sets and unfinished workouts, when requesting records, then only the warmup counts, and not in volume (#145)', () => {
    const workouts = [
      makeWorkout('w-mixed', new Date(2026, 11, 8, 17, 0), [
        { exerciseId: SQUAT, name: 'Knebøy', sets: [{ weightKg: 100, reps: 5 }] },
        {
          exerciseId: SQUAT,
          name: 'Knebøy',
          sets: [
            { weightKg: 200, reps: 1, setKind: 'warmup' },
            { weightKg: 180, reps: 2, done: false },
          ],
        },
        {
          exerciseId: ASSISTED,
          name: 'Assisted Pull Up',
          type: 'bodyweight_assisted',
          sets: [{ weightKg: 50, reps: 20 }],
        },
      ]),
      makeWorkout(
        'w-active',
        new Date(2026, 11, 8, 18, 0),
        [{ exerciseId: SQUAT, name: 'Knebøy', sets: [{ weightKg: 300, reps: 1 }] }],
        false,
      ),
    ];

    const records = recordsForPeriod(workouts, SQUAT, 'week', new Date(2026, 11, 9, 12, 0));

    expect(records).toEqual({
      topWeightKg: 200,
      mostRepsAtWeight: { weightKg: 100, reps: 5 },
      bestE1rmKg: 200,
      bestSessionVolumeKg: 500,
    });

    expect(recordsForPeriod(workouts, ASSISTED, 'all', new Date(2026, 11, 9, 12, 0))).toEqual({
      topWeightKg: null,
      mostRepsAtWeight: null,
      bestE1rmKg: null,
      bestSessionVolumeKg: null,
    });
  });

  test('Given workouts around period boundaries, when requesting week, month, year and all, then lower and upper bounds are respected (including Sunday today)', () => {
    const workouts = [
      makeWorkout('w-nov', new Date(2026, 10, 30, 23, 0), [
        { exerciseId: SQUAT, name: 'Knebøy', sets: [{ weightKg: 125, reps: 5 }] },
      ]),
      makeWorkout('w-sunday', new Date(2026, 11, 6, 23, 0), [
        { exerciseId: SQUAT, name: 'Knebøy', sets: [{ weightKg: 115, reps: 5 }] },
      ]),
      makeWorkout('w-monday', new Date(2026, 11, 7, 0, 1), [
        { exerciseId: SQUAT, name: 'Knebøy', sets: [{ weightKg: 105, reps: 5 }] },
      ]),
      makeWorkout('w-wednesday', new Date(2026, 11, 9, 8, 0), [
        { exerciseId: SQUAT, name: 'Knebøy', sets: [{ weightKg: 100, reps: 5 }] },
      ]),
      makeWorkout('w-later', new Date(2026, 11, 10, 8, 0), [
        { exerciseId: SQUAT, name: 'Knebøy', sets: [{ weightKg: 140, reps: 5 }] },
      ]),
    ];
    const wednesday = new Date(2026, 11, 9, 12, 0); // Wednesday Dec 9, 2026

    expect(recordsForPeriod(workouts, SQUAT, 'week', wednesday).topWeightKg).toBe(105);
    expect(recordsForPeriod(workouts, SQUAT, 'month', wednesday).topWeightKg).toBe(115);
    expect(recordsForPeriod(workouts, SQUAT, 'year', wednesday).topWeightKg).toBe(125);
    expect(recordsForPeriod(workouts, SQUAT, 'all', wednesday).topWeightKg).toBe(125);

    // Sunday belongs to the week starting Monday Dec 7 (excludes Sunday Dec 6, includes Monday Dec 7).
    const sunday = new Date(2026, 11, 13, 12, 0); // Sunday Dec 13, 2026
    const sundayWeek = recordsForPeriod(workouts.slice(0, 4), SQUAT, 'week', sunday);
    expect(sundayWeek.topWeightKg).toBe(105);
  });

  test('Given multiple workouts, high-rep sets and equal-rep ties, then best session volume takes max session (rounded to 2 decimals), e1RM is null above 12 reps, and heavier tie wins', () => {
    const workouts = [
      makeWorkout('w1', new Date(2026, 11, 8, 17, 0), [
        { exerciseId: SQUAT, name: 'Knebøy', sets: [{ weightKg: 60.25, reps: 15 }] },
      ]),
      makeWorkout('w2', new Date(2026, 11, 9, 17, 0), [
        { exerciseId: SQUAT, name: 'Knebøy', sets: [{ weightKg: 65, reps: 15 }] },
      ]),
    ];

    const records = recordsForPeriod(workouts, SQUAT, 'week', new Date(2026, 11, 9, 18, 0));
    expect(records.topWeightKg).toBe(65);
    expect(records.mostRepsAtWeight).toEqual({ weightKg: 65, reps: 15 });
    expect(records.bestE1rmKg).toBeNull();
    // Max of w1 (903.75) and w2 (975), not their sum.
    expect(records.bestSessionVolumeKg).toBe(975);

    const fractional = recordsForPeriod([workouts[0]!], SQUAT, 'week', new Date(2026, 11, 9, 18, 0));
    expect(fractional.bestSessionVolumeKg).toBe(903.75);
  });

  test('Given no qualifying workouts, when requesting records, then every record type is null', () => {
    const today = new Date(2026, 11, 15, 12, 0);

    expect(recordsForPeriod([], SQUAT, 'week', today)).toEqual({
      topWeightKg: null,
      mostRepsAtWeight: null,
      bestE1rmKg: null,
      bestSessionVolumeKg: null,
    });

    const otherExercise = makeWorkout('w', new Date(2026, 11, 14, 17, 0), [
      { exerciseId: 'other', name: 'Benkpress', sets: [{ weightKg: 100, reps: 5 }] },
    ]);
    expect(recordsForPeriod([otherExercise], SQUAT, 'all', today)).toEqual({
      topWeightKg: null,
      mostRepsAtWeight: null,
      bestE1rmKg: null,
      bestSessionVolumeKg: null,
    });
  });
});
