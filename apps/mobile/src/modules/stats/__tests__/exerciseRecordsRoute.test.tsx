import { configure, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import ExerciseDetailRoute from '@/app/exercise/[id]';
import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
  updateSetKind,
} from '@/modules/workout';
import { loadExerciseRecordsSummary } from '@/modules/stats';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

configure({ defaultIncludeHiddenElements: true });

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';

let mockDb: AppDb;
jest.mock('@/db', () => ({
  get db() {
    return mockDb;
  },
}));
jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } } }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({ id: 'f0000000-0000-4000-8000-000000000001' }),
}));
jest.mock('@/lib/navigation', () => ({
  ...jest.requireActual('@/lib/navigation'),
  safeBack: jest.fn(),
  safePush: jest.fn(),
}));

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

/** Squat: warmup 60 × 15, then 100 × 5 and 110 × 3 in one finished workout. */
async function seedSquat(type: 'weight_reps' | 'bodyweight_assisted' = 'weight_reps') {
  mockDb = await createTestDb();
  mockDb
    .insert(exercises)
    .values([{ id: SQUAT, name: 'Squat (Barbell)', type, primaryMuscles: ['quadriceps'], secondaryMuscles: [] }])
    .run();
  let n = 0;
  let clock = new Date('2026-12-01T17:00:00.000Z');
  const deps: RepositoryDeps = {
    db: mockDb,
    now: () => clock,
    newId: () => `00000000-0000-4000-8000-${String(++n + 100).padStart(12, '0')}`,
  };
  const workoutId = startEmptyWorkout(deps, USER);
  addExercisesToWorkout(deps, USER, workoutId, [SQUAT]);
  const exerciseRowId = getWorkoutView(mockDb, workoutId)!.exercises[0]!.id;
  const warmup = addSet(deps, exerciseRowId);
  updateSet(deps, warmup, { weightKg: 60, reps: 15 }, true);
  updateSetKind(deps, warmup, 'warmup');
  updateSet(deps, addSet(deps, exerciseRowId), { weightKg: 100, reps: 5 }, true);
  updateSet(deps, addSet(deps, exerciseRowId), { weightKg: 110, reps: 3 }, true);
  clock = new Date('2026-12-01T18:00:00.000Z');
  finishWorkout(deps, USER, workoutId);
}

const open = (weightUnit: 'kg' | 'lbs' = 'kg') => {
  const store: KeyValueStore = {
    getItemSync: (key) => (key === 'settings.weightUnit' ? weightUnit : null),
    setItemSync: () => undefined,
  };
  return render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(store)}>
        <ExerciseDetailRoute />
      </PreferencesProvider>
    </I18nextProvider>,
  );
};

const tile = (key: string) => within(screen.getByTestId(`exercise-record-${key}`));

describe('Exercise page records card (#47)', () => {
  test('Given squat 100 × 5 and 110 × 3 (and warmup 60 × 15), when I open the exercise page, then four cards show best set, Epley 1RM, best set volume and best session volume; the warmup does not count', async () => {
    await seedSquat();

    await open();

    const records = within(screen.getByTestId('exercise-detail-records'));
    expect(records.getByText('Rekorder')).toBeTruthy();
    expect(tile('bestSet').getByText('Beste sett')).toBeTruthy();
    expect(tile('bestSet').getByText('110 kg × 3')).toBeTruthy();
    expect(tile('e1rm').getByText('Estimert 1RM')).toBeTruthy();
    expect(tile('e1rm').getByText('121 kg')).toBeTruthy();
    expect(tile('bestSetVolume').getByText('Beste sett-volum')).toBeTruthy();
    expect(tile('bestSetVolume').getByText('500 kg')).toBeTruthy();
    expect(tile('bestSessionVolume').getByText('Beste øktvolum')).toBeTruthy();
    expect(tile('bestSessionVolume').getByText('830 kg')).toBeTruthy();
    expect(screen.getByTestId('exercise-record-bestSet').props.accessibilityLabel).toBe('Beste sett: 110 kg × 3');
  });

  test('Given an assisted exercise, when I open the exercise page, then no records card is shown, since more help is weaker', async () => {
    await seedSquat('bodyweight_assisted');

    await open();

    expect(screen.queryByTestId('exercise-detail-records')).toBeNull();
    expect(loadExerciseRecordsSummary(mockDb, USER, SQUAT)).toBeNull();
  });

  test('Given flight mode (no network), when I open the exercise page, then the records are read from local SQLite only', async () => {
    await seedSquat();
    const fetchSpy = jest.fn(() => Promise.reject(new Error('offline')));
    const realFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    try {
      await open();

      expect(tile('bestSet').getByText('110 kg × 3')).toBeTruthy();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test('Given lbs as the weight unit, when I open the exercise page, then the stored kg records show in lbs', async () => {
    await seedSquat();

    await open('lbs');

    expect(tile('bestSet').getByText('242,5 lbs × 3')).toBeTruthy();
    expect(tile('bestSetVolume').getByText(/^1\s102,3 lbs$/)).toBeTruthy();
  });
});
