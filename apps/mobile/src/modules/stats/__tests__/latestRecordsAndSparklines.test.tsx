import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import {
  detectWorkoutPersonalRecords,
  type ExerciseListEntry,
  type ExerciseTrendPoint,
  type LatestRecord,
  loadExercisePrBaselines,
  loadExerciseTrends,
  loadLatestRecords,
  sparklineFor,
  sparklinePoints,
  StatsScreen,
} from '@/modules/stats';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  startWorkoutFromPlan,
  updateSet,
  updateSetKind,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = '00000000-0000-4000-8000-000000000101';
const BENCH = '00000000-0000-4000-8000-000000000102';
const PLANK = '00000000-0000-4000-8000-000000000103';
const ASSISTED = '00000000-0000-4000-8000-000000000104';
const PULL_UP = '00000000-0000-4000-8000-000000000105';
const DIP = '00000000-0000-4000-8000-000000000106';

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

type SetEntry = { weightKg?: number; reps?: number; durationS?: number; kind?: 'warmup' };

describe('Latest records and sparklines from local SQLite (#123)', () => {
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
        { id: PLANK, name: 'Plank', type: 'duration' },
        { id: ASSISTED, name: 'Assisted Pull Up', type: 'bodyweight_assisted' },
        { id: PULL_UP, name: 'Pull Up', type: 'reps_only' },
        { id: DIP, name: 'Dip', type: 'bodyweight_weighted' },
      ])
      .run();
  });

  function logWorkout(atIso: string, blocks: Record<string, SetEntry[]>): string {
    clock = new Date(atIso);
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, Object.keys(blocks));
    for (const exercise of getWorkoutView(db, id)!.exercises) {
      for (const { kind, ...values } of blocks[exercise.exerciseId]!) {
        const setId = addSet(deps, exercise.id);
        if (kind) updateSetKind(deps, setId, kind);
        updateSet(deps, setId, values, true);
      }
    }
    clock = new Date(clock.getTime() + 45 * 60_000);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);
    return id;
  }

  function logWorkoutBlocks(atIso: string, blocks: [string, SetEntry[]][]): string {
    clock = new Date(atIso);
    // From a plan: a routine can hold the same exercise twice, the exercise picker cannot (#146).
    const started = startWorkoutFromPlan(deps, USER, {
      routineId: null,
      exercises: blocks.map(([exerciseId]) => ({ exerciseId, sets: 1 })),
    });
    if (!started.ok) throw new Error(started.code);
    const id = started.value;
    getWorkoutView(db, id)!.exercises.forEach((exercise, i) => {
      for (const entry of blocks[i]![1]) updateSet(deps, addSet(deps, exercise.id), entry, true);
    });
    clock = new Date(clock.getTime() + 45 * 60_000);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);
    return id;
  }

  /** The records.ts way, one workout at a time: baselines from everything before it. */
  function naiveLatest(ids: string[]): Pick<LatestRecord, 'workoutId' | 'exerciseId' | 'kind' | 'value'>[] {
    const order = ['top_weight', 'most_reps_at_weight', 'most_reps_without_weight', 'best_e1rm', 'best_session_volume'];
    const out: Pick<LatestRecord, 'workoutId' | 'exerciseId' | 'kind' | 'value'>[] = [];
    for (const id of [...ids].reverse()) {
      const view = getWorkoutView(db, id)!;
      const baselines = loadExercisePrBaselines(
        db,
        USER,
        view.exercises.map((e) => e.exerciseId),
        { before: view.startedAt },
      );
      const records = detectWorkoutPersonalRecords(view, baselines);
      const seen = new Set<string>();
      for (const exercise of view.exercises) {
        if (exercise.type === 'bodyweight_assisted' || seen.has(exercise.exerciseId)) continue;
        seen.add(exercise.exerciseId);
        const own = records.filter((r) => r.exerciseId === exercise.exerciseId);
        const kind = order.find((k) => own.some((r) => r.kind === k));
        const best = own.filter((r) => r.kind === kind).at(-1);
        if (best) out.push({ workoutId: id, exerciseId: best.exerciseId, kind: best.kind, value: best.value });
      }
    }
    return out;
  }

  test('Given several workouts with records, when loading the latest records, then they come newest first, one per exercise and workout, at most five, by the records.ts rules', () => {
    const w1 = logWorkout('2026-11-01T17:00:00.000Z', { [SQUAT]: [{ weightKg: 100, reps: 5 }], [BENCH]: [{ weightKg: 80, reps: 5 }] });
    const w2 = logWorkout('2026-11-05T17:00:00.000Z', { [SQUAT]: [{ weightKg: 105, reps: 5 }], [BENCH]: [{ weightKg: 80, reps: 6 }] });
    const w3 = logWorkout('2026-11-09T17:00:00.000Z', { [SQUAT]: [{ weightKg: 100, reps: 3 }], [ASSISTED]: [{ weightKg: 20, reps: 8 }] });
    const w4 = logWorkout('2026-11-12T17:00:00.000Z', {
      [SQUAT]: [{ weightKg: 100, reps: 8 }, { weightKg: 100, reps: 8 }],
      [BENCH]: [{ weightKg: 85, reps: 3 }],
    });
    const w5 = logWorkout('2026-11-15T17:00:00.000Z', { [ASSISTED]: [{ weightKg: 10, reps: 8 }], [BENCH]: [{ weightKg: 70, reps: 12 }] });
    const w6 = logWorkout('2026-11-20T17:00:00.000Z', { [SQUAT]: [{ weightKg: 110, reps: 2 }] });

    const latest = loadLatestRecords(db, USER);

    expect(latest.map((r) => [r.workoutId, r.exerciseId, r.kind, r.value])).toEqual([
      [w6, SQUAT, 'top_weight', 110],
      [w5, BENCH, 'best_e1rm', 98],
      [w4, SQUAT, 'most_reps_at_weight', 8],
      [w4, BENCH, 'top_weight', 85],
      [w2, SQUAT, 'top_weight', 105],
    ]);
    expect(latest[0]).toMatchObject({ exerciseName: 'Squat (Barbell)', weightKg: 110, reps: 2, date: new Date('2026-11-20T17:00:00.000Z') });
    // The bounded read gives the same records as detecting each workout against its full history.
    expect(latest.map(({ workoutId, exerciseId, kind, value }) => ({ workoutId, exerciseId, kind, value }))).toEqual(
      naiveLatest([w1, w2, w3, w4, w5, w6]).slice(0, 5),
    );
  });

  test('Given bodyweight sets, when loading the latest records, then more reps without weight is a record, and the first unweighted session after weighted history is not', () => {
    const ids = [
      logWorkout('2026-11-01T17:00:00.000Z', { [PULL_UP]: [{ reps: 8 }], [DIP]: [{ weightKg: 20, reps: 5 }] }),
      logWorkout('2026-11-03T17:00:00.000Z', { [PULL_UP]: [{ reps: 10 }, { reps: 9 }] }),
      // First dips without weight: no record, though weighted dips came before.
      logWorkout('2026-11-05T17:00:00.000Z', { [DIP]: [{ reps: 12 }] }),
      logWorkout('2026-11-07T17:00:00.000Z', { [DIP]: [{ reps: 15 }, { weightKg: 20, reps: 6 }] }),
    ];

    const latest = loadLatestRecords(db, USER, 20);

    expect(latest.map((r) => [r.workoutId, r.exerciseId, r.kind, r.value])).toEqual([
      [ids[3], DIP, 'most_reps_at_weight', 6],
      [ids[1], PULL_UP, 'most_reps_without_weight', 10],
    ]);
    expect(latest[1]).toMatchObject({ weightKg: null, reps: 10 });
    expect(latest.map(({ workoutId, exerciseId, kind, value }) => ({ workoutId, exerciseId, kind, value }))).toEqual(
      naiveLatest(ids),
    );
  });

  test('Given more than ten workouts with records and an exercise first done inside the newest ten, when loading the latest records, then they match per-workout detection over the newest ten', () => {
    const ids: string[] = [];
    for (let i = 0; i < 14; i++) {
      const blocks: Record<string, SetEntry[]> = { [SQUAT]: [{ weightKg: 100 + i * 2.5, reps: 5 }] };
      if (i >= 6) blocks[BENCH] = [{ weightKg: 60 + (i % 3) * 5, reps: 5 + (i % 2) }];
      if (i % 2 === 0) blocks[PULL_UP] = [{ reps: 6 + i }];
      ids.push(logWorkout(`2026-11-${String(i + 10)}T17:00:00.000Z`, blocks));
    }

    const latest = loadLatestRecords(db, USER, 50);

    expect(latest).toHaveLength(naiveLatest(ids.slice(-10)).length);
    expect(latest.map(({ workoutId, exerciseId, kind, value }) => ({ workoutId, exerciseId, kind, value }))).toEqual(
      naiveLatest(ids.slice(-10)),
    );
    expect(latest[0]).toMatchObject({ workoutId: ids[13], exerciseId: SQUAT, kind: 'top_weight', value: 132.5 });
    expect(loadLatestRecords(db, USER)).toHaveLength(5);
  });

  test('Given weights logged in lbs and one exercise in two blocks of a workout, when loading the latest records, then session volume records match per-workout detection', () => {
    // 45 lbs = 20.4117 kg, 95 lbs = 43.0913 kg, 100 lbs = 45.3592 kg.
    const ids = [
      logWorkoutBlocks('2026-11-01T17:00:00.000Z', [[SQUAT, [{ weightKg: 43.0913, reps: 7 }, { weightKg: 20.4117, reps: 10 }]]]),
      logWorkoutBlocks('2026-11-03T17:00:00.000Z', [
        [SQUAT, [{ weightKg: 43.0913, reps: 5 }]],
        [BENCH, [{ weightKg: 20.4117, reps: 12 }]],
        [SQUAT, [{ weightKg: 20.4117, reps: 9 }, { weightKg: 20.4117, reps: 9 }]],
      ]),
      logWorkoutBlocks('2026-11-05T17:00:00.000Z', [
        [SQUAT, [{ weightKg: 43.0913, reps: 6 }]],
        [SQUAT, [{ weightKg: 20.4117, reps: 8 }]],
        [BENCH, [{ weightKg: 20.4117, reps: 12 }, { weightKg: 20.4117, reps: 3 }]],
      ]),
      logWorkoutBlocks('2026-11-07T17:00:00.000Z', [
        [SQUAT, [{ weightKg: 45.3592, reps: 1 }]],
        [SQUAT, [{ weightKg: 43.0913, reps: 6 }, { weightKg: 20.4117, reps: 10 }]],
      ]),
    ];
    expect(getWorkoutView(db, ids[1]!)!.exercises.filter((e) => e.exerciseId === SQUAT)).toHaveLength(2);

    const latest = loadLatestRecords(db, USER, 50);

    expect(latest.map(({ workoutId, exerciseId, kind, value }) => ({ workoutId, exerciseId, kind, value }))).toEqual(
      naiveLatest(ids),
    );
    expect(latest.map((r) => [r.workoutId, r.exerciseId, r.kind])).toEqual([
      [ids[3], SQUAT, 'top_weight'],
      [ids[2], BENCH, 'best_session_volume'],
      [ids[1], SQUAT, 'best_session_volume'],
    ]);
  });

  test('Given a warmup that beats the record, when loading the latest records, then it is listed, later sets are measured against it, and sparklines leave it out (#145)', () => {
    const ids = [
      logWorkout('2026-11-01T17:00:00.000Z', { [SQUAT]: [{ weightKg: 100, reps: 5 }] }),
      logWorkout('2026-11-03T17:00:00.000Z', { [SQUAT]: [{ weightKg: 120, reps: 1, kind: 'warmup' }, { weightKg: 90, reps: 5 }] }),
      logWorkout('2026-11-05T17:00:00.000Z', { [SQUAT]: [{ weightKg: 110, reps: 1 }] }),
    ];

    const latest = loadLatestRecords(db, USER);

    expect(latest.map((r) => [r.workoutId, r.kind, r.value])).toEqual([[ids[1], 'top_weight', 120]]);
    expect(latest.map(({ workoutId, exerciseId, kind, value }) => ({ workoutId, exerciseId, kind, value }))).toEqual(
      naiveLatest(ids),
    );
    expect(loadExerciseTrends(db, USER).get(SQUAT)!.map((p) => p.liftKg)).toEqual([100, 90, 110]);
  });

  test('Given history older than the searched workouts, when loading the latest records, then a lift below an old best is no record', () => {
    logWorkout('2026-01-01T17:00:00.000Z', { [SQUAT]: [{ weightKg: 140, reps: 1 }] });
    for (let i = 0; i < 10; i++) {
      logWorkout(`2026-11-${String(i + 10)}T17:00:00.000Z`, { [SQUAT]: [{ weightKg: 100 + i, reps: 1 }] });
    }

    expect(loadLatestRecords(db, USER)).toEqual([]);
  });

  test('Given an exercise first done inside the searched workouts, when it is beaten later, then the later workout has the record', () => {
    logWorkout('2026-11-01T17:00:00.000Z', { [SQUAT]: [{ weightKg: 100, reps: 5 }] });
    const w2 = logWorkout('2026-11-05T17:00:00.000Z', { [SQUAT]: [{ weightKg: 100, reps: 5 }, { weightKg: 100, reps: 5 }] });

    expect(loadLatestRecords(db, USER).map((r) => [r.workoutId, r.kind, r.value])).toEqual([[w2, 'best_session_volume', 1000]]);
  });

  test('Given several exercises, when loading the sparkline data, then each gets its best e1RM, lift, reps and time per workout, oldest first, the newest twelve', () => {
    for (let i = 0; i < 13; i++) {
      logWorkout(`2026-10-${String(i + 10)}T17:00:00.000Z`, { [SQUAT]: [{ weightKg: 100 + i, reps: 5 }, { weightKg: 90, reps: 15 }] });
    }
    logWorkout('2026-11-01T17:00:00.000Z', { [BENCH]: [{ weightKg: 60, reps: 20 }], [PLANK]: [{ durationS: 60 }] });
    logWorkout('2026-11-02T17:00:00.000Z', { [PLANK]: [{ durationS: 75 }, { durationS: 45 }] });

    const trends = loadExerciseTrends(db, USER);

    const squat = trends.get(SQUAT)!;
    expect(squat).toHaveLength(12);
    expect(squat[0]).toEqual({ startedAt: new Date('2026-10-11T17:00:00.000Z'), e1rmKg: 117.8, liftKg: 101, reps: 15, durationS: null });
    expect(squat.at(-1)!.liftKg).toBe(112);
    expect(trends.get(BENCH)).toEqual([
      { startedAt: new Date('2026-11-01T17:00:00.000Z'), e1rmKg: null, liftKg: 60, reps: 20, durationS: null },
    ]);
    expect(trends.get(PLANK)!.map((p) => p.durationS)).toEqual([60, 75]);
  });

  test('Given many exercises, when loading the sparkline data, then it runs one query for all rows', () => {
    logWorkout('2026-11-01T17:00:00.000Z', { [SQUAT]: [{ weightKg: 100, reps: 5 }], [BENCH]: [{ weightKg: 80, reps: 5 }] });
    logWorkout('2026-11-02T17:00:00.000Z', { [PLANK]: [{ durationS: 60 }], [ASSISTED]: [{ weightKg: 20, reps: 8 }] });
    // Every SQL statement goes through sql.js' prepare.
    const client = (db as unknown as { session: { client: { prepare: (sql: string) => unknown } } }).session.client;
    const prepare = jest.spyOn(client, 'prepare');

    const trends = loadExerciseTrends(db, USER);

    expect(trends.size).toBe(4);
    // sql.js' drizzle driver prepares a statement twice for .all(); count distinct statements.
    expect(new Set(prepare.mock.calls.map(([sql]) => sql)).size).toBe(1);
  });
});

const POINTS: ExerciseTrendPoint[] = [
  { startedAt: new Date(2026, 10, 1), e1rmKg: 100, liftKg: 90, reps: 5, durationS: null },
  { startedAt: new Date(2026, 10, 5), e1rmKg: null, liftKg: 80, reps: 15, durationS: null },
  { startedAt: new Date(2026, 10, 9), e1rmKg: 110, liftKg: 95, reps: 5, durationS: null },
];
const ENTRY: Parameters<typeof sparklineFor>[0] = {
  type: 'weight_reps',
  bestE1rmKg: 110,
  heaviestKg: 95,
  heaviestReps: 5,
  heaviestLoadKg: null,
  mostReps: 15,
  longestDurationS: null,
  longestDistanceM: null,
  leastAssistKg: null,
  leastAssistReps: null,
};

describe('Sparkline points (#123)', () => {
  test('Given an exercise with e1RM, when picking its sparkline, then it plots best e1RM per workout and skips workouts without one', () => {
    expect(sparklineFor(ENTRY, POINTS)).toEqual({ metric: 'e1rm', values: [100, 110] });
  });

  test('Given exercises without e1RM, when picking their sparkline, then they plot their headline metric, and assisted or one-point rows get none', () => {
    expect(sparklineFor({ ...ENTRY, bestE1rmKg: null }, POINTS)).toEqual({ metric: 'weight', values: [90, 80, 95] });
    expect(
      sparklineFor({ ...ENTRY, type: 'reps_only', bestE1rmKg: null, heaviestKg: null, heaviestReps: null }, POINTS),
    ).toEqual({ metric: 'reps', values: [5, 15, 5] });
    expect(sparklineFor({ ...ENTRY, type: 'bodyweight_assisted', leastAssistKg: 10, leastAssistReps: 5 }, POINTS)).toBeNull();
    expect(sparklineFor(ENTRY, POINTS.slice(0, 1))).toBeNull();
    expect(sparklineFor(ENTRY, undefined)).toBeNull();
  });

  test('Given values, when laid out, then the oldest is left, the highest is at the top and a flat series sits in the middle', () => {
    expect(sparklinePoints([100, 110, 105], 56, 22, 3)).toEqual([
      { x: 3, y: 19 },
      { x: 28, y: 3 },
      { x: 53, y: 11 },
    ]);
    expect(sparklinePoints([5, 5]).map((p) => p.y)).toEqual([11, 11]);
  });
});

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map(Object.entries(initial));
  return {
    getItemSync: (k) => map.get(k) ?? null,
    setItemSync: (k, v) => {
      map.set(k, v);
    },
  };
}

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const ROWS: ExerciseListEntry[] = [
  {
    exerciseId: SQUAT,
    name: 'Squat (Barbell)',
    type: 'weight_reps',
    primaryMuscles: ['quadriceps'],
    heaviestKg: 110,
    heaviestReps: 2,
    bestE1rmKg: 126.7,
    mostReps: 8,
    heaviestLoadKg: null,
    longestDurationS: null,
    longestDistanceM: null,
    leastAssistKg: null,
    leastAssistReps: null,
    workouts: 3,
    lastPerformedAt: new Date(2026, 10, 20, 17, 0),
  },
  {
    exerciseId: BENCH,
    name: 'Bench Press (Barbell)',
    type: 'weight_reps',
    primaryMuscles: ['chest'],
    heaviestKg: 85,
    heaviestReps: 3,
    bestE1rmKg: 93.5,
    mostReps: 12,
    heaviestLoadKg: null,
    longestDurationS: null,
    longestDistanceM: null,
    leastAssistKg: null,
    leastAssistReps: null,
    workouts: 1,
    lastPerformedAt: new Date(2026, 10, 15, 17, 0),
  },
];

const LATEST: LatestRecord[] = [
  {
    workoutId: 'w6',
    exerciseId: SQUAT,
    exerciseName: 'Squat (Barbell)',
    date: new Date(2026, 10, 20, 17, 0),
    kind: 'top_weight',
    value: 110,
    weightKg: 110,
    reps: 2,
  },
  {
    workoutId: 'w5',
    exerciseId: BENCH,
    exerciseName: 'Bench Press (Barbell)',
    date: new Date(2026, 10, 15, 17, 0),
    kind: 'best_session_volume',
    value: 2400,
    weightKg: null,
    reps: null,
  },
];

const TRENDS = new Map<string, ExerciseTrendPoint[]>([
  [
    SQUAT,
    [
      { startedAt: new Date(2026, 10, 1), e1rmKg: 116.7, liftKg: 100, reps: 5, durationS: null },
      { startedAt: new Date(2026, 10, 20), e1rmKg: 126.7, liftKg: 110, reps: 2, durationS: null },
    ],
  ],
]);

const wrap = (onOpenExercise = jest.fn(), store = memoryStore()) =>
  render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(store)}>
        <StatsScreen
          records={ROWS}
          latestRecords={LATEST}
          trends={TRENDS}
          onBack={jest.fn()}
          onOpenExercise={onOpenExercise}
        />
      </PreferencesProvider>
    </I18nextProvider>,
  );

describe('Statistikk: latest records strip and sparklines (#123)', () => {
  test('Given latest records, when I open Statistikk, then the strip shows them newest first above the list', async () => {
    await wrap();

    expect(screen.getByText('Siste rekorder')).toBeTruthy();
    const labels = screen
      .getAllByLabelText(/^Rekord i /)
      .map((node) => node.props.accessibilityLabel as string);
    expect(labels).toHaveLength(2);
    expect(labels[0]).toBe('Rekord i Squat (Barbell): Tyngste 110 kilo × 2, 20. nov.');
    expect(labels[1]).toMatch(/^Rekord i Bench Press \(Barbell\): Øktvolum 2\s400 kilo, 15\. nov\.$/);
  });

  test('Given the strip, when I tap a record, then that exercise page opens', async () => {
    const open = jest.fn();
    await wrap(open);

    await fireEvent.press(screen.getByTestId(`stats-latest-record-${BENCH}`));
    expect(open).toHaveBeenCalledWith(BENCH);
  });

  test('Given lbs as weight unit, when I open Statistikk, then the strip shows lbs converted from stored kg', async () => {
    await wrap(jest.fn(), memoryStore({ 'settings.weightUnit': 'lbs' }));

    // 110 kg = 242.5 lbs.
    expect(screen.getByText('242,5 lbs × 2')).toBeTruthy();
  });

  test('Given trend points for one exercise, when I open Statistikk, then only that row has a sparkline, read out as the row value', async () => {
    await wrap();

    // The sparkline is hidden from screen readers; the row reads it out instead.
    expect(screen.getByTestId(`stats-sparkline-${SQUAT}`, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId(`stats-sparkline-${BENCH}`, { includeHiddenElements: true })).toBeNull();
    const row = screen.getByLabelText(/^Squat \(Barbell\): tyngste/);
    expect(row.props.accessibilityValue).toEqual({ text: 'Utvikling siste 2 økter: fra 116,7 kilo til 126,7 kilo' });
  });

  test('Given a record in reps without weight, when I open Statistikk, then the strip shows reps only, without a weight unit', async () => {
    const pullUp: LatestRecord = {
      workoutId: 'w7',
      exerciseId: PULL_UP,
      exerciseName: 'Pull Up',
      date: new Date(2026, 10, 22, 17, 0),
      kind: 'most_reps_without_weight',
      value: 10,
      weightKg: null,
      reps: 10,
    };
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <StatsScreen records={ROWS} latestRecords={[pullUp]} onBack={jest.fn()} onOpenExercise={jest.fn()} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.getByText('10 reps')).toBeTruthy();
    expect(screen.getByLabelText('Rekord i Pull Up: Flest reps uten vekt 10 reps, 22. nov.')).toBeTruthy();
  });

  test('Given an unweighted pull-ups record in the strip, when I tap it, then the exercise page opens, not the weighted stats page', async () => {
    const pullUp: LatestRecord = {
      workoutId: 'w7',
      exerciseId: PULL_UP,
      exerciseName: 'Pull Up',
      date: new Date(2026, 10, 22, 17, 0),
      kind: 'most_reps_without_weight',
      value: 10,
      weightKg: null,
      reps: 10,
    };
    const openStats = jest.fn();
    const openPage = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <StatsScreen
            records={ROWS}
            latestRecords={[pullUp]}
            onBack={jest.fn()}
            onOpenExercise={openStats}
            onOpenExercisePage={openPage}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByTestId(`stats-latest-record-${PULL_UP}`));
    expect(openPage).toHaveBeenCalledWith(PULL_UP);
    expect(openStats).not.toHaveBeenCalled();
  });

  test('Given no latest records, when I open Statistikk, then there is no strip', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <StatsScreen records={ROWS} latestRecords={[]} onBack={jest.fn()} onOpenExercise={jest.fn()} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.queryByTestId('stats-latest-records')).toBeNull();
  });
});
