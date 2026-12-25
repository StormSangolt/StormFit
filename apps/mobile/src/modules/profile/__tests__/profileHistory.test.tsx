import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { HISTORY_PAGE_SIZE, loadProfileHistory, ProfileScreen } from '@/modules/profile';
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
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
/** Day 1 of the fictive history; workout n starts n days later. */
const DAY_1 = Date.parse('2026-11-01T17:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

// The screen reads the signed-in user and re-reads on database changes; neither exists in Jest.
let mockOffline = false;
jest.mock('@/modules/auth', () => ({
  useAuth: () =>
    mockOffline
      ? { session: { user: { id: '00000000-0000-4000-8000-000000000001' } }, offline: true }
      : { session: { user: { id: '00000000-0000-4000-8000-000000000001', email: 'test@example.com' } }, offline: false },
  signOut: jest.fn(),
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

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('2.6 own history on Profil (#40)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;

  beforeEach(async () => {
    mockOffline = false;
    db = await createTestDb();
    clock = new Date(DAY_1);
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
  });

  /** Starts a workout on day `day` with one ticked squat set; finishes it an hour later unless `finish` is false. */
  function logWorkout(day: number, userId = USER, finish = true): string {
    clock = new Date(DAY_1 + (day - 1) * DAY_MS);
    const id = startEmptyWorkout(deps, userId);
    addExercisesToWorkout(deps, userId, id, [SQUAT]);
    const exerciseId = getWorkoutView(db, id)!.exercises[0]!.id;
    updateSet(deps, addSet(deps, exerciseId), { weightKg: 100, reps: day }, true);
    if (finish) {
      clock = new Date(clock.getTime() + 60 * 60 * 1000);
      expect(finishWorkout(deps, userId, id).ok).toBe(true);
    }
    return id;
  }

  const days = (ids: string[]) => ids.map((id) => getWorkoutView(db, id)!.exercises[0]!.sets[0]!.reps);

  test('given 5 workouts, when I scroll Profil, then the 3 newest come first and the rest load at the bottom', () => {
    for (let day = 1; day <= 5; day++) logWorkout(day);
    logWorkout(6, OTHER_USER);

    expect(HISTORY_PAGE_SIZE).toBe(3);
    const first = loadProfileHistory(db, USER, HISTORY_PAGE_SIZE);
    expect(first.finishedCount).toBe(5);
    expect(days(first.workouts.map((w) => w.id))).toEqual([5, 4, 3]);
    expect(first.hasMore).toBe(true);

    const all = loadProfileHistory(db, USER, 2 * HISTORY_PAGE_SIZE);
    expect(days(all.workouts.map((w) => w.id))).toEqual([5, 4, 3, 2, 1]);
    expect(all.hasMore).toBe(false);
  });

  test('given 25 workouts, reading a long page takes no more database queries than a short one', () => {
    for (let day = 1; day <= 25; day++) logWorkout(day);
    // The SQLite connection under Drizzle: every query is one prepare().
    const client = (db as unknown as { session: { client: { prepare: (sql: string) => unknown } } }).session.client;
    const prepare = jest.spyOn(client, 'prepare');
    const queriesFor = (limit: number) => {
      prepare.mockClear();
      const page = loadProfileHistory(db, USER, limit);
      expect(page.workouts).toHaveLength(Math.min(limit, 25));
      return prepare.mock.calls.length;
    };

    expect(queriesFor(25)).toBe(queriesFor(2));
    prepare.mockRestore();
  });

  test('given 3 workouts, each card on a page gets its own exercise and sets', () => {
    for (let day = 1; day <= 3; day++) logWorkout(day);
    const page = loadProfileHistory(db, USER, 3);
    expect(page.workouts.map((w) => w.exercises.length)).toEqual([1, 1, 1]);
    expect(page.workouts.map((w) => w.exercises[0]!.sets.map((s) => s.reps))).toEqual([[3], [2], [1]]);
  });

  test('given an active workout, it is neither counted nor shown until it is finished', () => {
    logWorkout(1);
    const active = logWorkout(2, USER, false);

    const before = loadProfileHistory(db, USER, HISTORY_PAGE_SIZE);
    expect(before.finishedCount).toBe(1);
    expect(before.workouts.map((w) => w.id)).not.toContain(active);

    clock = new Date(clock.getTime() + 60 * 60 * 1000);
    expect(finishWorkout(deps, USER, active).ok).toBe(true);
    const after = loadProfileHistory(db, USER, HISTORY_PAGE_SIZE);
    expect(after.finishedCount).toBe(2);
    expect(after.workouts[0]!.id).toBe(active);
  });

  const renderProfile = () =>
    render(
      <I18nextProvider i18n={i18n}>
        <ProfileScreen deps={deps} />
      </I18nextProvider>,
    );

  test('given no finished workout (only an active one), Profil shows the empty state, count of 0, and settings button', async () => {
    const navigateSpy = jest.spyOn(router, 'navigate').mockImplementation(() => undefined);
    logWorkout(1, USER, false);
    await renderProfile();

    expect(screen.getByTestId('profile-kpi-row')).toBeTruthy();
    expect(screen.getAllByText('0').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('profile-empty-state')).toBeTruthy();
    expect(screen.getByText(/Ingen fullførte økter ennå/)).toBeTruthy();
    expect(screen.getByTestId('profile-open-settings')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('profile-empty-action'));
    expect(navigateSpy).toHaveBeenCalledWith('/(tabs)/workout');
    navigateSpy.mockRestore();
  });

  test('given offline mode, Profil says workouts stay on this phone and has no sign out', async () => {
    mockOffline = true;
    logWorkout(1);
    await renderProfile();

    expect(screen.getByText('Frakoblet modus: øktene lagres bare på denne telefonen.')).toBeTruthy();
    expect(screen.queryByText('Logg ut')).toBeNull();
    expect(screen.queryByText(/Logget inn som/)).toBeNull();
    expect(within(screen.getByTestId('profile-kpi-row')).getAllByText('1').length).toBeGreaterThanOrEqual(1);
  });

  test('given 7 workouts, Profil shows the count, 3 workouts, and 3 more each time the list nears the bottom', async () => {
    for (let day = 1; day <= 7; day++) logWorkout(day);
    await renderProfile();

    expect(within(screen.getByTestId('profile-kpi-row')).getByText('7')).toBeTruthy();
    expect(screen.queryByText(/Ingen fullførte økter/)).toBeNull();
    const list = screen.getByTestId('profile-history');
    expect(list.props.data).toHaveLength(3);
    expect(list.props.onEndReachedThreshold).toBeGreaterThanOrEqual(1);

    await act(async () => fireEvent(list, 'onEndReached'));
    expect(screen.getByTestId('profile-history').props.data).toHaveLength(6);
    await act(async () => fireEvent(screen.getByTestId('profile-history'), 'onEndReached'));
    expect(screen.getByTestId('profile-history').props.data).toHaveLength(7);
  });
});
