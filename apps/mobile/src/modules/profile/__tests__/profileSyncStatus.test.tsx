import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Profiler } from 'react';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises, workouts } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ProfileScreen } from '@/modules/profile';
import { dbChanges, DbQueryPausedContext } from '@/db/useDbQuery';
import { notifySyncStatus, pushOutbox, readOutbox, STALE_AFTER_MS, type RemoteStore } from '@/modules/sync';
import { finishWorkout, getWorkoutView, startWorkoutFromPlan, updateSet, type RepositoryDeps } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';
const T0 = new Date('2026-12-10T17:00:00.000Z');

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

const failingRemote: RemoteStore = {
  async upsert() {
    return { ok: false, message: 'row violates check constraint', status: 400 };
  },
  async remove() {
    return { ok: true };
  },
};
const offlineRemote: RemoteStore = {
  async upsert() {
    return { ok: false, message: 'TypeError: Network request failed' };
  },
  async remove() {
    return { ok: false, message: 'TypeError: Network request failed' };
  },
};
const okRemote: RemoteStore = {
  async upsert() {
    return { ok: true };
  },
  async remove() {
    return { ok: true };
  },
};

describe('Quiet sync status in Profile', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;

  beforeEach(async () => {
    mockOffline = false;
    clock = T0;
    db = await createTestDb();
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
  });

  function logOfflineWorkout() {
    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const setId = getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!.id;
    updateSet(deps, setId, { weightKg: 80, reps: 8 }, true);
    finishWorkout(deps, USER, started.value);
  }

  function renderProfile(paused = false, onRender: () => void = () => undefined) {
    const ui = (p: boolean) => (
      <I18nextProvider i18n={i18n}>
        <DbQueryPausedContext.Provider value={p}>
          <Profiler id="profile" onRender={onRender}>
            <ProfileScreen deps={deps} />
          </Profiler>
        </DbQueryPausedContext.Provider>
      </I18nextProvider>
    );
    return { ui, result: render(ui(paused)) };
  }

  test('Given a workout that is waiting to sync or has synced, when viewing Profile, then no sync status or badge is shown', async () => {
    logOfflineWorkout();
    await renderProfile().result;

    expect(screen.queryByTestId('profile-sync-status')).toBeNull();
    expect(screen.queryByText('Venter')).toBeNull();

    await pushOutbox(db, okRemote, () => T0, USER);
    await act(async () => notifySyncStatus());

    expect(readOutbox(db)).toHaveLength(0);
    expect(screen.queryByTestId('profile-sync-status')).toBeNull();
  });

  test('Given changes that have waited for over a day, when Profile refreshes, then a small notice with «Synk nå» and a «Venter» badge are shown', async () => {
    logOfflineWorkout();
    await renderProfile().result;
    expect(screen.queryByTestId('profile-sync-status')).toBeNull();

    clock = new Date(T0.getTime() + STALE_AFTER_MS + 60_000);
    await act(async () => notifySyncStatus());

    expect(screen.getByText(/er ikke synket på over et døgn/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Synk nå' })).toBeTruthy();
    expect(screen.getByText('Venter')).toBeTruthy();

    // Once it syncs, the notice and badge go away.
    await pushOutbox(db, okRemote, () => clock, USER);
    await act(async () => notifySyncStatus());
    expect(screen.queryByTestId('profile-sync-status')).toBeNull();
    expect(screen.queryByText('Venter')).toBeNull();
  });

  test('Given the server rejects a change, when viewing Profile, then «Synk feilet» with «Prøv igjen» and a «Feilet» badge are shown, and retry clears backoff', async () => {
    logOfflineWorkout();
    await renderProfile().result;

    await pushOutbox(db, failingRemote, () => T0, USER);
    await act(async () => notifySyncStatus());

    expect(screen.getByText(/Synk feilet/)).toBeTruthy();
    expect(screen.getByText('Feilet')).toBeTruthy();
    expect(readOutbox(db).every((r) => r.nextRetryAt !== null)).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Prøv igjen' }));
    expect(readOutbox(db).every((r) => r.nextRetryAt === null)).toBe(true);

    await pushOutbox(db, okRemote, () => T0, USER);
    await act(async () => notifySyncStatus());
    expect(screen.queryByTestId('profile-sync-status')).toBeNull();
    expect(screen.queryByText('Feilet')).toBeNull();
  });

  test('#22 Given Hevy answers with an error, when viewing Profile, then the workout shows that it is not in Hevy', async () => {
    logOfflineWorkout();
    const workoutId = db.select({ id: workouts.id }).from(workouts).get()!.id;
    const ui = (state?: 'waiting' | 'failed') => (
      <I18nextProvider i18n={i18n}>
        <ProfileScreen deps={deps} hevyProblems={new Map(state ? [[workoutId, state]] : [])} />
      </I18nextProvider>
    );
    const view = await render(ui('failed'));
    expect(screen.getByText('Ikke i Hevy')).toBeTruthy();
    await view.rerender(ui('waiting'));
    expect(screen.getByText('Venter på Hevy')).toBeTruthy();
    await view.rerender(ui());
    expect(screen.queryByText(/Hevy/)).toBeNull();
  });

  test('Given a recent change that failed only because of the network, when viewing Profile, then nothing is shown', async () => {
    logOfflineWorkout();
    await renderProfile().result;

    await pushOutbox(db, offlineRemote, () => T0, USER);
    await act(async () => notifySyncStatus());

    expect(readOutbox(db).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('profile-sync-status')).toBeNull();
    expect(screen.queryByText('Feilet')).toBeNull();
    expect(screen.queryByText('Venter')).toBeNull();
  });

  test('Given Profile is hidden, when a set is logged, then the outbox is not read and Profile is not rendered, and the status is right when Profile shows again', async () => {
    logOfflineWorkout();
    let renders = 0;
    const { ui, result } = renderProfile(true, () => void renders++);
    await result;
    await pushOutbox(db, failingRemote, () => T0, USER);

    // Logging a set writes the set and the outbox, then the change feed and the sync round notify the screen.
    logOfflineWorkout();
    const select = jest.spyOn(db, 'select');
    const rendersBefore = renders;
    await act(async () => {
      dbChanges().onChange('sets');
      notifySyncStatus();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(select).not.toHaveBeenCalled();
    expect(renders).toBe(rendersBefore);
    expect(screen.queryByTestId('profile-sync-status')).toBeNull();

    await screen.rerender(ui(false));
    expect(screen.getByText(/Synk feilet/)).toBeTruthy();
    select.mockRestore();
  });

  test('Given offline-only build mode, Profile hides cloud sync status badges', async () => {
    mockOffline = true;
    logOfflineWorkout();
    clock = new Date(T0.getTime() + STALE_AFTER_MS + 60_000);
    await renderProfile().result;

    expect(screen.queryByTestId('profile-sync-status')).toBeNull();
    expect(screen.queryByText('Venter')).toBeNull();
  });
});
