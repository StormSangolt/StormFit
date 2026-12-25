import { act, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { router, Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';

import CalendarRoute from '@/app/calendar';
import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, PreferencesProvider } from '@/lib/preferences';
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

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';

const mockDeps = {} as RepositoryDeps;
// expo-router's own test mocks would replace the Reanimated stand-in from jestSetup.ts.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
jest.mock('@/lib/repositoryDeps', () => ({
  get repositoryDeps() {
    return mockDeps;
  },
}));
jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } }, offline: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/i18n', () => ({ LANGUAGE_CHOICES: ['system', 'nb', 'en'], setLanguage: jest.fn(), storedLanguageChoice: () => 'system' }));
jest.mock('expo-sqlite', () => ({
  ...jest.requireActual('expo-sqlite'),
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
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

describe('Calendar route opened from the week card (#63)', () => {
  let clock: Date;

  beforeEach(async () => {
    const db: AppDb = await createTestDb();
    let n = 0;
    Object.assign(mockDeps, {
      db,
      now: () => clock,
      newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    });
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
  });

  function logWorkoutOn(day: Date, title: string) {
    clock = day;
    const id = startEmptyWorkout(mockDeps, USER);
    addExercisesToWorkout(mockDeps, USER, id, [BENCH]);
    const exId = getWorkoutView(mockDeps.db, id)!.exercises[0]!.id;
    updateSet(mockDeps, addSet(mockDeps, exId), { weightKg: 80, reps: 8 }, true);
    expect(finishWorkout(mockDeps, USER, id, { title }).ok).toBe(true);
  }

  test('Given the calendar was prefetched without a date, when a day with two workouts is opened, then that month is shown with the day selected and both listed', async () => {
    // A past month, so the default "current month" view can never pass by accident.
    logWorkoutOn(new Date(2024, 2, 12, 9, 0), 'Morgenøkt');
    logWorkoutOn(new Date(2024, 2, 12, 17, 0), 'Kveldsøkt');

    const store = createPreferencesStore({ getItemSync: () => null, setItemSync: () => undefined });
    await renderRouter(
      {
        _layout: () => (
          <I18nextProvider i18n={i18n}>
            <PreferencesProvider store={store}>
              <Stack />
            </PreferencesProvider>
          </I18nextProvider>
        ),
        index: () => null,
        calendar: CalendarRoute,
      },
      { initialUrl: '/' },
    );

    await act(async () => router.prefetch('/calendar'));
    await act(async () => router.push({ pathname: '/calendar', params: { date: '2024-03-12' } }));

    expect(screen.getByTestId('calendar-month-title').props.children).toBe('Mars 2024');
    expect(screen.getByTestId('calendar-selected-day-workouts')).toBeTruthy();
    expect(screen.getByText('Morgenøkt')).toBeTruthy();
    expect(screen.getByText('Kveldsøkt')).toBeTruthy();
  });
});
