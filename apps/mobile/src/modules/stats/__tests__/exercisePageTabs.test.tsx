import { configure, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import ExerciseDetailRoute from '@/app/exercise/[id]';
import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { ExerciseDetailScreen, getExerciseListItem } from '@/modules/exercises';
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

const store: KeyValueStore = { getItemSync: () => null, setItemSync: () => undefined };

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const wrap = (ui: React.ReactElement) => (
  <I18nextProvider i18n={i18n}>
    <PreferencesProvider store={createPreferencesStore(store)}>{ui}</PreferencesProvider>
  </I18nextProvider>
);

async function seed(workouts: number, type: 'weight_reps' | 'bodyweight_assisted' = 'weight_reps') {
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
  for (let i = 0; i < workouts; i++) {
    clock = new Date(`2026-12-0${i + 1}T17:00:00.000Z`);
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT]);
    updateSet(deps, addSet(deps, getWorkoutView(mockDb, id)!.exercises[0]!.id), { weightKg: 100 + i * 5, reps: 5 }, true);
    finishWorkout(deps, USER, id);
  }
}

const tab = (name: string) => fireEvent.press(screen.getByRole('radio', { name }));

describe('Exercise page tabs (#62)', () => {
  test('Given an exercise with logged workouts, when I switch tabs, then overview shows muscle map, graph and records, history shows the list, and how-to shows the empty state', async () => {
    await seed(2);
    await render(wrap(<ExerciseDetailRoute />));

    expect(screen.getByRole('radio', { name: 'Oversikt' }).props.accessibilityState).toEqual({ selected: true });
    expect(screen.getAllByTestId('muscle-map').length).toBeGreaterThan(0);
    expect(screen.getByTestId('stats-period-all')).toBeTruthy();
    expect(screen.getByTestId('exercise-detail-records')).toBeTruthy();
    expect(screen.queryByTestId('exercise-detail-history')).toBeNull();

    await tab('Historikk');
    expect(screen.getAllByTestId(/^exercise-history-(?!pr-)/)).toHaveLength(2);
    expect(screen.queryByTestId('exercise-detail-records')).toBeNull();
    expect(screen.queryByTestId('stats-period-all')).toBeNull();

    await tab('Slik gjør du');
    expect(screen.getByText('Ingen instruksjoner for denne øvelsen ennå.')).toBeTruthy();
    expect(screen.queryByTestId('exercise-detail-history')).toBeNull();
  });

  test('Given no logged workouts, when the page opens, then no graph is shown', async () => {
    await seed(0);
    await render(wrap(<ExerciseDetailRoute />));

    expect(screen.queryByTestId('stats-period-all')).toBeNull();
    expect(screen.getByTestId('exercise-detail-records')).toBeTruthy();
  });

  test('Given an assisted exercise with logged workouts, when the page opens, then neither graph nor records are shown', async () => {
    await seed(2, 'bodyweight_assisted');
    await render(wrap(<ExerciseDetailRoute />));

    expect(screen.queryByTestId('stats-period-all')).toBeNull();
    expect(screen.queryByTestId('exercise-detail-records')).toBeNull();
  });

  test('Given instructions, when I open how-to, then they show as numbered steps', async () => {
    await seed(0);
    const exercise = getExerciseListItem(mockDb, SQUAT)!;
    await render(wrap(<ExerciseDetailScreen exercise={exercise} onBack={jest.fn()} instructions={'Stå stødig.\n\nGå ned.'} />));

    await tab('Slik gjør du');

    expect(screen.getByText('1. Stå stødig.')).toBeTruthy();
    expect(screen.getByText('2. Gå ned.')).toBeTruthy();
  });

  test('Given a preview without history (routine editor), when the page opens, then there is no history tab', async () => {
    await seed(0);
    const exercise = getExerciseListItem(mockDb, SQUAT)!;
    await render(wrap(<ExerciseDetailScreen exercise={exercise} onBack={jest.fn()} />));

    expect(screen.queryByRole('radio', { name: 'Historikk' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'Slik gjør du' })).toBeTruthy();
  });
});
