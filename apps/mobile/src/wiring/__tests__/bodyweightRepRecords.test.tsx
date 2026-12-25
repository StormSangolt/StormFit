import { render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises, workouts } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { detectWorkoutPersonalRecords, exerciseHistory, loadExercisePrBaselines } from '@/modules/stats';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  getWorkoutViews,
  PrNotice,
  type PrNoticeData,
  type RepositoryDeps,
  updateSet,
  updateSetKind,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { loadLivePrBaselines, prNoticeForSetChange } from '@/wiring/livePersonalRecords';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const PULL_UP = '00000000-0000-4000-8000-000000000101';
const BENCH = '00000000-0000-4000-8000-000000000102';
const PUSH_UP = '00000000-0000-4000-8000-000000000103';
const ASSISTED_PULL_UP = '00000000-0000-4000-8000-000000000104';

function i18nFor(lng: 'nb' | 'en') {
  const instance = createInstance();
  void instance.use(initReactI18next).init({
    resources,
    defaultNS,
    ns: Object.keys(resources.nb),
    lng,
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return instance;
}

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItemSync: (k) => map.get(k) ?? null,
    setItemSync: (k, v) => void map.set(k, v),
  };
}

const renderNotice = (notice: PrNoticeData, lng: 'nb' | 'en') =>
  render(
    <I18nextProvider i18n={i18nFor(lng)}>
      <PreferencesProvider store={createPreferencesStore(memoryStore())}>
        <PrNotice notice={notice} onDismiss={jest.fn()} />
      </PreferencesProvider>
    </I18nextProvider>,
  );

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

interface Entry {
  weightKg?: number | null;
  reps: number;
  kind?: 'warmup';
  ticked?: boolean;
}

describe('120 rep records for bodyweight exercises without extra weight', () => {
  let db: AppDb;
  let clock: Date;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    clock = new Date('2026-12-01T17:00:00.000Z');
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: PULL_UP, name: 'Pull-ups', type: 'bodyweight_weighted' },
        { id: BENCH, name: 'Benkpress', type: 'weight_reps' },
        { id: PUSH_UP, name: 'Push-ups', type: 'reps_only' },
        { id: ASSISTED_PULL_UP, name: 'Assisterte pull-ups', type: 'bodyweight_assisted' },
      ])
      .run();
  });

  function startWith(atIso: string, exerciseId: string): { workoutId: string; workoutExerciseId: string } {
    clock = new Date(atIso);
    const workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [exerciseId]);
    return { workoutId, workoutExerciseId: getWorkoutView(db, workoutId)!.exercises[0]!.id };
  }

  function finish(workoutId: string) {
    clock = new Date(clock.getTime() + 45 * 60_000);
    expect(finishWorkout(deps, USER, workoutId).ok).toBe(true);
  }

  function logSets(workoutExerciseId: string, entries: Entry[]) {
    for (const entry of entries) {
      const setId = addSet(deps, workoutExerciseId);
      if (entry.kind === 'warmup') updateSetKind(deps, setId, 'warmup');
      clock = new Date(clock.getTime() + 60_000);
      updateSet(deps, setId, { weightKg: entry.weightKg ?? null, reps: entry.reps }, entry.ticked ?? true);
    }
  }

  function logFinishedWorkout(atIso: string, exerciseId: string, entries: Entry[]): string {
    const { workoutId, workoutExerciseId } = startWith(atIso, exerciseId);
    logSets(workoutExerciseId, entries);
    finish(workoutId);
    return workoutId;
  }

  /** Ticks one set in the active workout the way the route does, and returns the live notice. */
  function tickInActiveWorkout(atIso: string, exerciseId: string, entry: Entry) {
    const { workoutId, workoutExerciseId } = startWith(atIso, exerciseId);
    const setId = addSet(deps, workoutExerciseId);
    if (entry.kind === 'warmup') updateSetKind(deps, setId, 'warmup');
    const before = getWorkoutView(db, workoutId)!;
    const baselines = loadLivePrBaselines(db, USER, workoutId, [exerciseId]);
    const values = { weightKg: entry.weightKg ?? null, reps: entry.reps };
    clock = new Date(clock.getTime() + 10 * 60_000);
    expect(updateSet(deps, setId, values, true).ok).toBe(true);
    const notice = prNoticeForSetChange(before, baselines, setId, values, true, clock);
    return { workoutId, setId, notice };
  }

  function historyFor(exerciseId: string) {
    const all = db.select({ id: workouts.id }).from(workouts).all().map((w) => w.id);
    return exerciseHistory(getWorkoutViews(db, all), exerciseId);
  }

  test('Given best pull-ups without weight is 8 reps, when I tick 10 reps without weight, then it is a most-reps-without-weight PR live and in history, labelled in nb and en', async () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', PULL_UP, [{ reps: 8 }, { reps: 6 }]);

    const { workoutId, setId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', PULL_UP, { reps: 10 });

    expect(notice).toMatchObject({ setId, exerciseName: 'Pull-ups', weightKg: null, reps: 10 });
    const nb = await renderNotice(notice!, 'nb');
    expect(screen.getByText('Flest reps! Pull-ups: 10 reps')).toBeTruthy();
    await nb.unmount();
    await renderNotice(notice!, 'en');
    expect(screen.getByText('Most reps! Pull-ups: 10 reps')).toBeTruthy();

    finish(workoutId);
    const records = detectWorkoutPersonalRecords(
      getWorkoutView(db, workoutId)!,
      loadExercisePrBaselines(db, USER, [PULL_UP], { excludeWorkoutId: workoutId }),
    );
    expect(records).toEqual([
      {
        exerciseId: PULL_UP,
        exerciseName: 'Pull-ups',
        setId,
        kind: 'most_reps_without_weight',
        value: 10,
        previousValue: 8,
        weightKg: null,
        reps: 10,
      },
    ]);
    expect(historyFor(PULL_UP).map((r) => r.sets)).toEqual([
      [{ weightKg: null, reps: 10, durationS: null, distanceM: null, isPr: true }],
      [
        { weightKg: null, reps: 8, durationS: null, distanceM: null, isPr: false },
        { weightKg: null, reps: 6, durationS: null, distanceM: null, isPr: false },
      ],
    ]);
  });

  test('Given no earlier pull-up sessions, when my first session has 8 and then 10 reps without weight, then no set gets a PR mark live or in history', () => {
    const { workoutId, workoutExerciseId } = startWith('2026-12-05T17:00:00.000Z', PULL_UP);
    logSets(workoutExerciseId, [{ reps: 8 }, { reps: 10 }]);

    const live = loadLivePrBaselines(db, USER, workoutId, [PULL_UP]);
    expect(detectWorkoutPersonalRecords(getWorkoutView(db, workoutId)!, live)).toEqual([]);

    finish(workoutId);
    expect(historyFor(PULL_UP).flatMap((r) => r.sets.map((s) => s.isPr))).toEqual([false, false]);
  });

  test('Given best pull-ups without weight is 8 reps, when I tick a warmup set of 12 reps, then it is a PR and raises the record (#145)', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', PULL_UP, [{ reps: 8 }]);

    const { workoutId, setId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', PULL_UP, {
      reps: 12,
      kind: 'warmup',
    });

    expect(notice?.setId).toBe(setId);
    finish(workoutId);
    expect(loadExercisePrBaselines(db, USER, [PULL_UP]).get(PULL_UP)!.bestRepsWithoutWeight).toBe(12);
    expect(historyFor(PULL_UP).flatMap((r) => r.sets)).toEqual([
      { weightKg: null, reps: 12, durationS: null, distanceM: null, isPr: true },
      { weightKg: null, reps: 8, durationS: null, distanceM: null, isPr: false },
    ]);
  });

  test('Given an earlier session with 8 ticked reps and 15 unticked reps, when I tick 10 reps without weight, then only completed sets count and 10 is a PR', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', PULL_UP, [{ reps: 8 }, { reps: 15, ticked: false }]);

    expect(loadExercisePrBaselines(db, USER, [PULL_UP]).get(PULL_UP)!.bestRepsWithoutWeight).toBe(8);
    const { setId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', PULL_UP, { reps: 10 });

    expect(notice?.setId).toBe(setId);
  });

  test('Given best pull-ups without weight is 10 reps, when I tick 10 reps again, then it is not a PR', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', PULL_UP, [{ reps: 10 }]);

    const { notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', PULL_UP, { reps: 10 });

    expect(notice).toBeNull();
  });

  test('Given a weight-and-reps exercise with earlier sets, when I tick a set without weight with more reps, then the rep rule without weight does not apply', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', BENCH, [{ weightKg: 60, reps: 8 }]);

    const { notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', BENCH, { reps: 20 });

    expect(notice).toBeNull();
    expect(loadExercisePrBaselines(db, USER, [BENCH]).get(BENCH)!.bestRepsWithoutWeight).toBeNull();
  });

  test('Given best push-ups (reps only) is 20 reps, when I tick 25 reps, then it is a PR', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', PUSH_UP, [{ reps: 20 }]);

    const { setId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', PUSH_UP, { reps: 25 });

    expect(notice).toMatchObject({ setId, exerciseName: 'Push-ups', weightKg: null, reps: 25 });
  });

  test('Given best pull-ups without weight is 15 reps and with 10 kg is 5 reps, when I tick 10 kg × 6, then the weighted rules apply and it is a PR', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', PULL_UP, [{ reps: 15 }, { weightKg: 10, reps: 5 }]);

    const { setId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', PULL_UP, { weightKg: 10, reps: 6 });

    expect(notice).toMatchObject({ setId, exerciseName: 'Pull-ups', weightKg: 10, reps: 6 });
  });

  test('Given best pull-ups at 0 kg is 8 reps, when I tick 10 reps with no weight, then 0 kg counts as without weight and it is a PR', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', PULL_UP, [{ weightKg: 0, reps: 8 }]);

    const { setId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', PULL_UP, { reps: 10 });

    expect(notice).toMatchObject({ setId, exerciseName: 'Pull-ups', weightKg: null, reps: 10 });
  });

  test('Given only pull-ups without weight before, when my first weighted session has 10 kg × 5 and then 15 kg × 5, then no set gets a PR mark live or in history', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', PULL_UP, [{ reps: 12 }]);
    const { workoutId, workoutExerciseId } = startWith('2026-12-05T17:00:00.000Z', PULL_UP);
    logSets(workoutExerciseId, [
      { weightKg: 10, reps: 5 },
      { weightKg: 15, reps: 5 },
    ]);

    const live = loadLivePrBaselines(db, USER, workoutId, [PULL_UP]);
    expect(detectWorkoutPersonalRecords(getWorkoutView(db, workoutId)!, live)).toEqual([]);

    finish(workoutId);
    expect(historyFor(PULL_UP).flatMap((r) => r.sets.map((s) => s.isPr))).toEqual([false, false, false]);
  });

  test('Given only weighted pull-ups before, when my first session without weight has 8 and then 10 reps, then no set gets a PR mark live or in history', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', PULL_UP, [{ weightKg: 10, reps: 5 }]);
    const { workoutId, workoutExerciseId } = startWith('2026-12-05T17:00:00.000Z', PULL_UP);
    logSets(workoutExerciseId, [{ reps: 8 }, { reps: 10 }]);

    const live = loadLivePrBaselines(db, USER, workoutId, [PULL_UP]);
    expect(detectWorkoutPersonalRecords(getWorkoutView(db, workoutId)!, live)).toEqual([]);

    finish(workoutId);
    expect(historyFor(PULL_UP).flatMap((r) => r.sets.map((s) => s.isPr))).toEqual([false, false, false]);
  });

  test('Given an assisted exercise with earlier sets without weight, when I tick more reps without weight, then it never gets a PR mark', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', ASSISTED_PULL_UP, [{ reps: 6 }]);

    const { workoutId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', ASSISTED_PULL_UP, { reps: 9 });

    expect(notice).toBeNull();
    finish(workoutId);
    expect(historyFor(ASSISTED_PULL_UP).flatMap((r) => r.sets.map((s) => s.isPr))).toEqual([false, false]);
  });
});
