import { render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises, workouts } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { ok } from '@/lib/result';
import { ExerciseHistoryList, exerciseHistory, loadExercisePrBaselines } from '@/modules/stats';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  getWorkoutViews,
  PrNotice,
  type RepositoryDeps,
  SetRow,
  updateSet,
  updateSetKind,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { loadLivePrBaselines, prNoticeForSetChange } from '@/wiring/livePersonalRecords';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = '00000000-0000-4000-8000-000000000101';
const ASSISTED_DIP = '00000000-0000-4000-8000-000000000102';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItemSync: (k) => map.get(k) ?? null,
    setItemSync: (k, v) => void map.set(k, v),
  };
}

const wrap = (ui: React.ReactElement, prefs: Record<string, string> = {}) =>
  render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(memoryStore(prefs))}>{ui}</PreferencesProvider>
    </I18nextProvider>,
  );

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

interface Entry {
  weightKg: number;
  reps: number;
  kind?: 'warmup';
}

describe('30 personal records marked live and in history', () => {
  let db: AppDb;
  let clock: Date;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    clock = new Date('2026-12-01T17:00:00.000Z');
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Knebøy', type: 'weight_reps' },
        { id: ASSISTED_DIP, name: 'Assistert dips', type: 'bodyweight_assisted' },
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

  function logFinishedWorkout(atIso: string, exerciseId: string, entries: Entry[]): string {
    const { workoutId, workoutExerciseId } = startWith(atIso, exerciseId);
    for (const entry of entries) {
      const setId = addSet(deps, workoutExerciseId);
      if (entry.kind === 'warmup') updateSetKind(deps, setId, 'warmup');
      updateSet(deps, setId, { weightKg: entry.weightKg, reps: entry.reps }, true);
    }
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
    const values = { weightKg: entry.weightKg, reps: entry.reps };
    clock = new Date(clock.getTime() + 10 * 60_000);
    expect(updateSet(deps, setId, values, true).ok).toBe(true);
    const notice = prNoticeForSetChange(before, baselines, setId, values, true, clock);
    return { workoutId, setId, notice };
  }

  function historyFor(exerciseId: string) {
    const all = db.select({ id: workouts.id }).from(workouts).all().map((w) => w.id);
    return exerciseHistory(getWorkoutViews(db, all), exerciseId);
  }

  test('Given best squat 100 × 5, when I tick a working set 105 × 3, then the set gets a PR badge and a live notice, and the record shows in the squat history', async () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', SQUAT, [{ weightKg: 100, reps: 5 }]);

    const { workoutId, setId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', SQUAT, {
      weightKg: 105,
      reps: 3,
    });

    expect(notice).toMatchObject({ setId, exerciseName: 'Knebøy', weightKg: 105, reps: 3 });

    const tickedSet = getWorkoutView(db, workoutId)!.exercises[0]!.sets.find((s) => s.id === setId)!;
    const view = await wrap(
      <>
        <SetRow
          index={0}
          set={tickedSet}
          fields={['weight', 'reps']}
          required={['weight', 'reps']}
          previous={null}
          onChange={() => ok()}
          canDelete={false}
          onDelete={jest.fn()}
          isPr
        />
        <PrNotice notice={notice!} onDismiss={jest.fn()} />
      </>,
    );
    expect(screen.getByTestId(`set-pr-badge-${setId}`)).toBeTruthy();
    expect(screen.getByLabelText('Personlig rekord')).toBeTruthy();
    expect(screen.getByText('Ny tyngste vekt! Knebøy: 105 kg × 3')).toBeTruthy();
    await view.unmount();

    finish(workoutId);
    const rows = historyFor(SQUAT);
    expect(rows.map((r) => r.sets)).toEqual([
      [{ weightKg: 105, reps: 3, durationS: null, distanceM: null, isPr: true }],
      [{ weightKg: 100, reps: 5, durationS: null, distanceM: null, isPr: false }],
    ]);

    await wrap(<ExerciseHistoryList rows={rows} />);
    expect(screen.getByTestId(`exercise-history-pr-${workoutId}-0`)).toBeTruthy();
    expect(screen.getByText('PR 105 kg × 3')).toBeTruthy();
    expect(screen.getByLabelText('105 kg × 3, personlig rekord')).toBeTruthy();
  });

  test('Given best squat 100 × 5, when I tick a warmup set 110 × 5, then it gets a PR mark live and in history (#145)', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', SQUAT, [
      { weightKg: 60, reps: 5, kind: 'warmup' },
      { weightKg: 100, reps: 5 },
    ]);

    const { workoutId, setId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', SQUAT, {
      weightKg: 110,
      reps: 5,
      kind: 'warmup',
    });

    expect(notice).toMatchObject({ setId, exerciseName: 'Knebøy', weightKg: 110, reps: 5 });
    finish(workoutId);
    // Only a warmup that was a record is listed in history; the 60 kg one is not.
    expect(historyFor(SQUAT).flatMap((r) => r.sets)).toEqual([
      { weightKg: 110, reps: 5, durationS: null, distanceM: null, isPr: true },
      { weightKg: 100, reps: 5, durationS: null, distanceM: null, isPr: false },
    ]);
  });

  test('Given no earlier squat sessions, when I tick my very first squat set, then it gets no PR mark live or in history', () => {
    const { workoutId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', SQUAT, { weightKg: 60, reps: 8 });

    expect(notice).toBeNull();
    finish(workoutId);
    expect(historyFor(SQUAT).flatMap((r) => r.sets)).toEqual([{ weightKg: 60, reps: 8, durationS: null, distanceM: null, isPr: false }]);
  });

  test('Given an assisted exercise with earlier sessions, when I tick a warmup with more help, then it never gets a PR mark (#145)', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', ASSISTED_DIP, [{ weightKg: 20, reps: 8 }]);

    const { workoutId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', ASSISTED_DIP, {
      weightKg: 30,
      reps: 12,
      kind: 'warmup',
    });

    expect(notice).toBeNull();
    finish(workoutId);
    expect(historyFor(ASSISTED_DIP).flatMap((r) => r.sets.map((s) => s.isPr))).toEqual([false]);
  });

  test('Given an assisted exercise with earlier sessions, when I tick a set with more help or more reps, then it never gets a PR mark', () => {
    logFinishedWorkout('2026-12-01T17:00:00.000Z', ASSISTED_DIP, [{ weightKg: 20, reps: 8 }]);

    const { workoutId, notice } = tickInActiveWorkout('2026-12-05T17:00:00.000Z', ASSISTED_DIP, {
      weightKg: 30,
      reps: 12,
    });

    expect(notice).toBeNull();
    finish(workoutId);
    expect(historyFor(ASSISTED_DIP).flatMap((r) => r.sets.map((s) => s.isPr))).toEqual([false, false]);
  });

  test('Given only the newest sessions are passed with the baseline before them, when exerciseHistory runs, then marks match the full history', () => {
    const first = logFinishedWorkout('2026-12-01T17:00:00.000Z', SQUAT, [{ weightKg: 120, reps: 3 }]);
    logFinishedWorkout('2026-12-03T17:00:00.000Z', SQUAT, [{ weightKg: 110, reps: 3 }]);
    logFinishedWorkout('2026-12-05T17:00:00.000Z', SQUAT, [{ weightKg: 125, reps: 2 }]);

    const newest = db
      .select({ id: workouts.id })
      .from(workouts)
      .all()
      .map((w) => w.id)
      .filter((id) => id !== first);
    const prior = loadExercisePrBaselines(db, USER, [SQUAT], { before: new Date('2026-12-02T00:00:00.000Z') });
    const rows = exerciseHistory(getWorkoutViews(db, newest), SQUAT, prior.get(SQUAT));

    expect(rows.map((r) => r.sets[0]!.isPr)).toEqual([true, false]);
  });
});
