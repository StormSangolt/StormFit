import { act, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { AppState, type AppStateStatus } from 'react-native';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import {
  loadProfileOverview,
  logBodyWeight,
  profileInitials,
  ProfileScreen,
} from '@/modules/profile';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
  updateSetKind,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';

jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001', email: 'storm@example.com' } }, offline: true }),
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

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItemSync: (k) => map.get(k) ?? null,
    setItemSync: (k, v) => {
      map.set(k, v);
    },
  };
}

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('Profile overview & This week card (#191)', () => {
  let db: AppDb;
  let clock: Date;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    clock = new Date(2026, 11, 12, 12, 0, 0);
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
  });

  function logOn(day: number, kg: number, reps: number) {
    clock = new Date(2026, 11, day, 17, 0, 0);
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [BENCH]);
    const exId = getWorkoutView(db, id)!.exercises[0]!.id;
    updateSet(deps, addSet(deps, exId), { weightKg: kg, reps }, true);
    clock = new Date(2026, 11, day, 17, 45, 0);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);
  }

  test('Given workouts logged this week offline, when Profil opens in airplane mode, then the week card shows marked days and accurate totals in the chosen unit', async () => {
    // Dec 2026: Mon 7 Dec, Wed 9 Dec (today = Sat 12 Dec)
    logOn(7, 100, 5); // 500 kg, 45 min, 1 set
    logOn(9, 80, 10); // 800 kg, 45 min, 1 set

    const today = new Date(2026, 11, 12, 12, 0, 0);
    const overview = loadProfileOverview(db, USER, today);

    expect(overview.week.workoutCount).toBe(2);
    expect(overview.week.totalVolumeKg).toBe(1300);
    expect(overview.week.workingSets).toBe(2);
    expect(overview.week.days.filter((d) => d.trained).map((d) => d.dayNumber)).toEqual([7, 9]);
    expect(overview.currentStreakWeeks).toBe(1);
    expect(profileInitials('storm@example.com')).toBe('ST');

    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <ProfileScreen deps={deps} today={today} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.getByTestId('profile-open-settings')).toBeTruthy();
    expect(screen.getByTestId('profile-kpi-row')).toBeTruthy();
    expect(screen.getByTestId('profile-open-stats')).toBeTruthy();
    const weekCard = screen.getByTestId('profile-week-card');
    expect(weekCard).toBeTruthy();
    expect(weekCard.props.accessibilityLabel).toContain('7, 9');
    expect(weekCard.props.accessibilityLabel).toContain('2 økter');
    expect(weekCard.props.accessibilityLabel).toContain('2 sett');
    expect(weekCard.props.accessibilityHint).toBe('Åpne kalender');
    expect(screen.getByText('Serie')).toBeTruthy();
    expect(screen.getByText('2 økter')).toBeTruthy();
    expect(screen.getByText(/1\s?300 kg/)).toBeTruthy();
    expect(screen.getByText('2 sett')).toBeTruthy();
  });

  test('Given body weights logged on 1 and 10 December, when Profil opens, then the body weight row shows the latest weight', async () => {
    expect(logBodyWeight(deps, USER, { date: new Date(2026, 11, 1, 8), weightKg: 80 }).ok).toBe(true);
    expect(logBodyWeight(deps, USER, { date: new Date(2026, 11, 10, 8), weightKg: 78.4 }).ok).toBe(true);

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <ProfileScreen deps={deps} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.getByTestId('profile-open-body-weight')).toBeTruthy();
    expect(screen.getByTestId('profile-body-weight-latest').props.children).toBe('78,4 kg');
  });

  test('Given workouts with fractional kg weights this week, when aggregating via SQL, then the weekly volume is rounded to 2 decimals', () => {
    logOn(7, 10.04, 1);
    logOn(9, 10.04, 1);

    const today = new Date(2026, 11, 12, 12, 0, 0);
    const overview = loadProfileOverview(db, USER, today);

    expect(overview.week.totalVolumeKg).toBe(20.08);
  });

  test('Given warmups, unticked sets, an active workout and another user, when loading profile overview via SQL, then only the user’s finished working sets count', () => {
    // Previous week (Tue 1 Dec) + this week (Mon 7 Dec) -> 2-week streak.
    logOn(1, 60, 10);

    clock = new Date(2026, 11, 7, 17, 0, 0);
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [BENCH]);
    const exId = getWorkoutView(db, id)!.exercises[0]!.id;
    const warmupId = addSet(deps, exId);
    updateSetKind(deps, warmupId, 'warmup');
    updateSet(deps, warmupId, { weightKg: 40, reps: 10 }, true); // warmup -> excluded
    const workingId = addSet(deps, exId);
    updateSet(deps, workingId, { weightKg: 100, reps: 5 }, true); // 500 kg -> included
    const untickedId = addSet(deps, exId);
    updateSet(deps, untickedId, { weightKg: 100, reps: 5 }, false); // unticked -> excluded
    clock = new Date(2026, 11, 7, 17, 30, 0);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);

    // Another user's finished workout this week -> excluded.
    clock = new Date(2026, 11, 8, 17, 0, 0);
    const otherId = startEmptyWorkout(deps, OTHER_USER);
    addExercisesToWorkout(deps, OTHER_USER, otherId, [BENCH]);
    const otherExId = getWorkoutView(db, otherId)!.exercises[0]!.id;
    updateSet(deps, addSet(deps, otherExId), { weightKg: 200, reps: 10 }, true);
    clock = new Date(2026, 11, 8, 17, 45, 0);
    expect(finishWorkout(deps, OTHER_USER, otherId).ok).toBe(true);

    // Unfinished active workout this week -> excluded.
    clock = new Date(2026, 11, 9, 17, 0, 0);
    const activeId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, activeId, [BENCH]);
    const activeExId = getWorkoutView(db, activeId)!.exercises[0]!.id;
    updateSet(deps, addSet(deps, activeExId), { weightKg: 120, reps: 5 }, true);

    const today = new Date(2026, 11, 12, 12, 0, 0);
    const overview = loadProfileOverview(db, USER, today);
    expect(overview.week.workoutCount).toBe(1);
    expect(overview.week.totalDurationS).toBe(30 * 60);
    expect(overview.week.workingSets).toBe(1);
    expect(overview.week.totalVolumeKg).toBe(500);
    expect(overview.currentStreakWeeks).toBe(2);

    expect(overview.week.days.filter((d) => d.trained).map((d) => d.dayNumber)).toEqual([7]);
  });

  test('Given the clock crosses into a new week on Monday, when the app returns to foreground, then Profile refreshes this week to 0 workouts', async () => {
    // Sun 13 Dec 2026 is the end of the week; Mon 14 Dec 2026 starts the new week.
    logOn(12, 100, 5);
    clock = new Date(2026, 11, 13, 23, 55, 0);

    let appStateListener: ((state: AppStateStatus) => void) | undefined;
    const addSpy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      appStateListener = listener;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });

    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <ProfileScreen deps={deps} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.getByText('1 økt')).toBeTruthy();

    // Advance past midnight into Monday and return the app to foreground.
    clock = new Date(2026, 11, 14, 0, 5, 0);
    await act(async () => {
      appStateListener?.('active');
    });

    expect(screen.getByText('0 økter')).toBeTruthy();
    addSpy.mockRestore();
  });

  test('Given Profil stays open across Sunday midnight without backgrounding, when local midnight passes, then the week resets automatically', async () => {
    logOn(13, 100, 5); // Sunday 13 Dec
    clock = new Date(2026, 11, 13, 23, 58, 0);

    jest.useFakeTimers();
    try {
      const store = createPreferencesStore(memoryStore());
      await render(
        <I18nextProvider i18n={i18n}>
          <PreferencesProvider store={store}>
            <ProfileScreen deps={deps} />
          </PreferencesProvider>
        </I18nextProvider>,
      );

      expect(screen.getByText('1 økt')).toBeTruthy();

      clock = new Date(2026, 11, 14, 0, 0, 2);
      await act(async () => {
        jest.advanceTimersByTime(3 * 60 * 1000);
      });

      expect(screen.getByText('0 økter')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});
