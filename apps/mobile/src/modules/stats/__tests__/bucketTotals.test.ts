import { bucketTotals, resolveDateRange, type ResolvedDateRange } from '@/modules/stats';
import type { WorkoutView } from '@/modules/workout';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000001';
const ASSISTED = 'f0000000-0000-4000-8000-000000000002';
const PULLUP = 'f0000000-0000-4000-8000-000000000003';

type TestSet = {
  weightKg: number | null;
  reps: number | null;
  setKind?: 'normal' | 'warmup' | 'drop' | 'failure';
  done?: boolean;
};

function makeWorkout(
  id: string,
  startedAt: Date,
  durationMin: number,
  exercises: {
    exerciseId: string;
    name: string;
    type?: 'weight_reps' | 'bodyweight_assisted';
    sets: TestSet[];
  }[],
): WorkoutView {
  return {
    id,
    userId: USER,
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

function simpleWorkout(id: string, startedAt: Date): WorkoutView {
  return makeWorkout(id, startedAt, 30, [
    { exerciseId: BENCH, name: 'Bench Press (Barbell)', sets: [{ weightKg: 100, reps: 5 }] },
  ]);
}

const NOVEMBER: ResolvedDateRange = {
  from: new Date(2026, 10, 1, 0, 0, 0, 0),
  to: new Date(2026, 10, 30, 23, 59, 59, 999),
  bucket: 'month',
};

describe('56 bucket totals (#308)', () => {
  test('Given completed workouts with working, warmup and assisted sets, when summing per month, then each metric follows its rule', () => {
    const benchSession = makeWorkout('w1', new Date(2026, 10, 10, 17, 0), 60, [
      {
        exerciseId: BENCH,
        name: 'Bench Press (Barbell)',
        sets: [
          { weightKg: 60, reps: 10, setKind: 'warmup' },
          { weightKg: 100, reps: 5 },
          { weightKg: 102.5, reps: 4 },
          { weightKg: 100, reps: 5, done: false },
        ],
      },
      {
        exerciseId: ASSISTED,
        name: 'Assisted Pull-Up',
        type: 'bodyweight_assisted',
        sets: [{ weightKg: 20, reps: 8 }],
      },
      {
        exerciseId: PULLUP,
        name: 'Pull-Up',
        sets: [{ weightKg: null, reps: 10 }],
      },
    ]);
    const secondSession = makeWorkout('w2', new Date(2026, 10, 12, 17, 0), 30, [
      { exerciseId: BENCH, name: 'Bench Press (Barbell)', sets: [{ weightKg: 80, reps: 10 }] },
    ]);
    const workouts = [benchSession, secondSession];

    expect(bucketTotals(workouts, NOVEMBER, 'volume')).toEqual([{ key: '2026-11', label: 'Nov', value: 1710 }]);
    expect(bucketTotals(workouts, NOVEMBER, 'sets')).toEqual([{ key: '2026-11', label: 'Nov', value: 5 }]);
    expect(bucketTotals(workouts, NOVEMBER, 'duration')).toEqual([{ key: '2026-11', label: 'Nov', value: 5400 }]);
    expect(bucketTotals(workouts, NOVEMBER, 'workouts')).toEqual([{ key: '2026-11', label: 'Nov', value: 2 }]);
  });

  test('Given buckets without workouts, when summing, then every bucket is present with value 0', () => {
    const monthRange: ResolvedDateRange = {
      from: new Date(2026, 8, 1, 0, 0, 0, 0),
      to: new Date(2026, 10, 30, 23, 59, 59, 999),
      bucket: 'month',
    };
    const quarterRange: ResolvedDateRange = {
      from: new Date(2026, 0, 1, 0, 0, 0, 0),
      to: new Date(2026, 8, 30, 23, 59, 59, 999),
      bucket: 'quarter',
    };
    const october = simpleWorkout('oct', new Date(2026, 9, 5, 10, 0));
    const may = simpleWorkout('may', new Date(2026, 4, 5, 10, 0));

    const months = bucketTotals([october], monthRange, 'workouts');
    expect(months.map((row) => row.key)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(months.map((row) => row.value)).toEqual([0, 1, 0]);

    const quarters = bucketTotals([may], quarterRange, 'workouts');
    expect(quarters.map((row) => row.key)).toEqual(['2026-Q1', '2026-Q2', '2026-Q3']);
    expect(quarters.map((row) => row.value)).toEqual([0, 1, 0]);
  });

  test('Given 1 mnd with two training days, when summing per day, then every day is a point and rest days are 0 (#114)', () => {
    const range = resolveDateRange('1m', new Date(2026, 11, 15, 12, 0));
    expect(range.bucket).toBe('day');
    const workouts = [
      simpleWorkout('d1', new Date(2026, 10, 18, 17, 0)),
      simpleWorkout('d2', new Date(2026, 11, 15, 8, 0)),
    ];

    const days = bucketTotals(workouts, range, 'workouts', 'nb');

    expect(days).toHaveLength(28);
    expect(days[0]).toEqual({ key: '2026-11-18', label: '18.11', value: 1 });
    expect(days[27]).toEqual({ key: '2026-12-15', label: '15.12', value: 1 });
    expect(days.slice(1, 27).every((day) => day.value === 0)).toBe(true);
  });

  test('Given a day range across the October DST change, when bucketing per day, then every date appears exactly once', () => {
    const range: ResolvedDateRange = {
      from: new Date(2026, 9, 23, 0, 0, 0, 0),
      to: new Date(2026, 9, 27, 23, 59, 59, 999),
      bucket: 'day',
    };

    const days = bucketTotals([simpleWorkout('dst', new Date(2026, 9, 25, 18, 0))], range, 'workouts', 'nb');

    expect(days.map((day) => day.key)).toEqual(['2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27']);
    expect(days.map((day) => day.value)).toEqual([0, 0, 1, 0, 0]);
  });

  test('Given workouts outside the period, when summing, then they are not counted', () => {
    const workouts = [
      simpleWorkout('before', new Date(2026, 9, 31, 23, 59)),
      simpleWorkout('inside', new Date(2026, 10, 15, 12, 0)),
      simpleWorkout('after', new Date(2026, 11, 1, 0, 0)),
    ];

    expect(bucketTotals(workouts, NOVEMBER, 'workouts')).toEqual([{ key: '2026-11', label: 'Nov', value: 1 }]);
    expect(bucketTotals(workouts, NOVEMBER, 'volume')).toEqual([{ key: '2026-11', label: 'Nov', value: 500 }]);
  });

  test('Given workouts on Monday, Sunday and the next Monday, when bucketing by week, then weeks start on Monday', () => {
    const range: ResolvedDateRange = {
      from: new Date(2026, 10, 2, 0, 0, 0, 0),
      to: new Date(2026, 10, 15, 23, 59, 59, 999),
      bucket: 'week',
    };
    const monday = simpleWorkout('mon', new Date(2026, 10, 2, 10, 0));
    const sunday = simpleWorkout('sun', new Date(2026, 10, 8, 23, 0));
    const nextMonday = simpleWorkout('next', new Date(2026, 10, 9, 0, 30));

    const rows = bucketTotals([monday, sunday, nextMonday], range, 'workouts');
    expect(rows.map((row) => row.key)).toEqual(['2026-W45', '2026-W46']);
    expect(rows.map((row) => row.label)).toEqual(['U45', 'U46']);
    expect(rows.map((row) => row.value)).toEqual([2, 1]);
  });

  test('Given an active (unfinished) workout and an inverted range, when summing, then unfinished workouts are skipped and inverted ranges return empty', () => {
    const active: WorkoutView = { ...simpleWorkout('active', new Date(2026, 10, 10, 12, 0)), endedAt: null };
    const finished = simpleWorkout('done', new Date(2026, 10, 11, 12, 0));

    expect(bucketTotals([active, finished], NOVEMBER, 'workouts')).toEqual([{ key: '2026-11', label: 'Nov', value: 1 }]);
    expect(bucketTotals([active, finished], NOVEMBER, 'volume')).toEqual([{ key: '2026-11', label: 'Nov', value: 500 }]);
    expect(bucketTotals([active, finished], NOVEMBER, 'sets')).toEqual([{ key: '2026-11', label: 'Nov', value: 1 }]);

    const inverted: ResolvedDateRange = {
      from: new Date(2026, 10, 12, 0, 0, 0, 0),
      to: new Date(2026, 10, 10, 23, 59, 59, 999),
      bucket: 'week',
    };
    expect(bucketTotals([finished], inverted, 'workouts')).toEqual([]);
  });

  test('Given a week range across DST and year-end rollover, when bucketing, then ISO week keys remain accurate', () => {
    const rolloverRange: ResolvedDateRange = {
      from: new Date(2026, 11, 28, 0, 0, 0, 0),
      to: new Date(2027, 0, 10, 23, 59, 59, 999),
      bucket: 'week',
    };
    const dec31 = simpleWorkout('dec31', new Date(2026, 11, 31, 12, 0));
    const jan4 = simpleWorkout('jan4', new Date(2027, 0, 4, 12, 0));
    const rows = bucketTotals([dec31, jan4], rolloverRange, 'workouts', 'en');
    expect(rows.map((row) => row.key)).toEqual(['2026-W53', '2027-W01']);
    expect(rows.map((row) => row.label)).toEqual(['W53', 'W1']);
    expect(rows.map((row) => row.value)).toEqual([1, 1]);
  });
});
