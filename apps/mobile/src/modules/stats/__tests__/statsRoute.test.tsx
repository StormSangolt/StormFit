import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import StatsRoute from '@/app/stats/index';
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
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';
const PLANK = 'f0000000-0000-4000-8000-000000000003';

// The route reads the app's database and the signed-in user; both are stand-ins here.
let mockDb: AppDb;
jest.mock('@/db', () => ({
  get db() {
    return mockDb;
  },
}));
const mockUserId = '00000000-0000-4000-8000-000000000001';
jest.mock('@/modules/auth', () => ({ useAuth: () => ({ session: { user: { id: mockUserId } } }) }));
const mockPush = jest.fn();
jest.mock('@/lib/navigation', () => ({
  ...jest.requireActual('@/lib/navigation'),
  safeBack: jest.fn(),
  safePush: (...args: unknown[]) => mockPush(...args),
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

async function seed(withWorkout: boolean) {
  mockDb = await createTestDb();
  mockDb
    .insert(exercises)
    .values([
      { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps', primaryMuscles: ['chest'], secondaryMuscles: [] },
      { id: PLANK, name: 'Plank', type: 'duration', primaryMuscles: ['abdominals'], secondaryMuscles: [] },
    ])
    .run();
  if (!withWorkout) return;
  let n = 0;
  let clock = new Date('2026-12-10T17:00:00.000Z');
  const deps: RepositoryDeps = {
    db: mockDb,
    now: () => clock,
    newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  };
  const id = startEmptyWorkout(deps, mockUserId);
  addExercisesToWorkout(deps, mockUserId, id, [BENCH, PLANK]);
  const [bench, plank] = getWorkoutView(mockDb, id)!.exercises;
  updateSet(deps, addSet(deps, bench!.id), { weightKg: 100, reps: 5 }, true);
  updateSet(deps, addSet(deps, plank!.id), { durationS: 60 }, true);
  clock = new Date('2026-12-10T18:00:00.000Z');
  finishWorkout(deps, mockUserId, id);
}

const open = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(store)}>
        <StatsRoute />
      </PreferencesProvider>
    </I18nextProvider>,
  );

// Frames run only when a test asks for one, so «before the first frame» never depends on timing (#132).
let frames = new Map<number, FrameRequestCallback>();
let lastFrameId = 0;
let frameSpies: jest.SpyInstance[] = [];

beforeEach(() => {
  frames = new Map();
  frameSpies = [
    jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.set(++lastFrameId, callback);
      return lastFrameId;
    }),
    jest.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((id) => {
      if (typeof id === 'number') frames.delete(id);
    }),
  ];
});

afterEach(() => frameSpies.forEach((spy) => spy.mockRestore()));

/** Runs the frames requested so far; frames they request wait for the next call. */
const nextFrame = () =>
  act(async () => {
    const due = [...frames.values()];
    frames.clear();
    due.forEach((callback) => callback(0));
  });

describe('Statistikk opens before it reads (#45)', () => {
  test('Given a user with workouts, when Statistikk opens, then nothing is read or shown before the first frame, and never the empty state', async () => {
    await seed(true);
    await open();

    expect(screen.queryByTestId('stats-empty-state')).toBeNull();
    expect(screen.queryByText('Bench Press (Barbell)')).toBeNull();

    await nextFrame();

    expect(screen.queryByTestId('stats-empty-state')).toBeNull();
    expect(screen.getByText('Bench Press (Barbell)')).toBeTruthy();
    expect(screen.getByTestId('stats-main-chart')).toBeTruthy();
    // Bench press only: chest and triceps are push, so the push side is the whole split.
    expect(screen.getByTestId('stats-muscle-balance')).toBeTruthy();
    expect(screen.queryByTestId('muscle-balance-empty')).toBeNull();
    expect(within(screen.getByTestId('muscle-balance-push-pull')).getByText('100 %')).toBeTruthy();
  });

  test('Given only the local database (flight mode), when I search and filter the exercise list, then it works from SQLite alone (#49)', async () => {
    await seed(true);
    await open();
    await nextFrame();

    await fireEvent.press(screen.getByText('Bryst'));
    expect(screen.getByText('Bench Press (Barbell)')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Søk i øvelser'), 'squat');
    expect(screen.queryByText('Bench Press (Barbell)')).toBeNull();
    expect(screen.getByTestId('stats-exercise-no-matches')).toBeTruthy();
  });

  test('Given a user without workouts, when Statistikk opens, then the empty state appears once the first read is done', async () => {
    await seed(false);
    await open();

    expect(screen.queryByTestId('stats-empty-state')).toBeNull();

    await nextFrame();

    expect(screen.getByTestId('stats-empty-state')).toBeTruthy();
    expect(screen.queryByTestId('stats-main-chart')).toBeNull();
  });

  test('Given a plank and a bench press, when I tap them in the list, then the plank opens the exercise page and the bench press its stats page (#126)', async () => {
    await seed(true);
    await open();
    await nextFrame();
    mockPush.mockClear();

    await fireEvent.press(screen.getByLabelText('Plank: Lengste tid 1:00'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/exercise/[id]', params: { id: PLANK } });

    await fireEvent.press(screen.getByLabelText('Bench Press (Barbell): tyngste 100 kg × 5, estimert 1RM 116,7 kilo'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/stats/[exerciseId]', params: { exerciseId: BENCH } });
  });
});
