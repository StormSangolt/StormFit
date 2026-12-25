/** One workout through the real screen: log offline, finish and sync when the network is back (#305). */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import ActiveWorkoutRoute from '@/app/workout/active';
import type { AppDb } from '@/db';
import { dbChanges } from '@/db/useDbQuery';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { seedExerciseLibrary } from '@/modules/exercises';
import { saveRoutine, startRoutine } from '@/modules/routines';
import { pushOutbox, readOutbox } from '@/modules/sync';
import { getActiveWorkoutId, getWorkoutView, listFinishedWorkoutIds, type RepositoryDeps } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { createFakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-000000000001';
const START = new Date('2026-12-14T17:00:00.000Z');
const END = new Date('2026-12-14T17:45:00.000Z');

// The route reads the app's database, the signed-in user and the app clock; all are stand-ins here.
let mockDb: AppDb;
let mockClock = START;
let mockIdCounter = 0;
const mockNewId = () => `00000000-0000-4000-a000-${String(++mockIdCounter).padStart(12, '0')}`;
jest.mock('@/db', () => ({
  get db() {
    return mockDb;
  },
}));
jest.mock('@/lib/repositoryDeps', () => ({
  repositoryDeps: {
    get db() {
      return mockDb;
    },
    now: () => mockClock,
    newId: () => mockNewId(),
  },
}));
jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } } }),
}));
jest.mock('@/wiring/appRestTimer', () => {
  const { createRestTimer } = jest.requireActual('@/modules/workout');
  return {
    appRestTimer: createRestTimer({
      now: () => new Date('2026-12-14T17:00:00.000Z'),
      alarm: { schedule: async () => null, cancel: () => undefined },
    }),
  };
});
jest.mock('@/lib/navigation', () => ({
  ...jest.requireActual('@/lib/navigation'),
  closeRoute: jest.fn(),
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

// The cold start of the whole screen can exceed Jest's 5 s default on a slow CI runner.
jest.setTimeout(30_000);

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItemSync: (k) => map.get(k) ?? null,
    setItemSync: (k, v) => void map.set(k, v),
  };
}

const deps = (): RepositoryDeps => ({ db: mockDb, now: () => mockClock, newId: mockNewId });

/** On the phone every write reaches the screen through SQLite's change feed; in Jest it is fed by hand. */
async function deliverDbChanges() {
  await act(async () => {
    for (const table of ['workouts', 'workout_exercises', 'sets']) dbChanges().onChange(table);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Types `text` into a field of the set and leaves it, as on the phone. */
async function typeInto(setId: string, field: 'weight' | 'reps', text: string) {
  await act(async () => {
    fireEvent.changeText(screen.getByTestId(`set-input-${setId}-${field}`), text);
  });
  await act(async () => {
    fireEvent(screen.getByTestId(`set-input-${setId}-${field}`), 'endEditing');
  });
  await deliverDbChanges();
}

async function press(element: ReturnType<typeof screen.getByText>) {
  await act(async () => {
    fireEvent.press(element);
  });
  await deliverDbChanges();
}

describe('A workout through the active workout screen', () => {
  test('Given a routine started without network, when I log two sets, finish on the screen and the network comes back, then the server has the workout and nothing waits in the outbox', async () => {
    const server = createFakeCloud({ offline: true });
    mockDb = await createTestDb();
    seedExerciseLibrary(mockDb, TEST_EXERCISES);
    const routine = saveRoutine(deps(), USER, { name: 'Push A', exercises: [{ exerciseId: TEST_BENCH_ID, targetSets: 2 }] });
    if (!routine.ok) throw new Error(routine.code);
    const started = startRoutine(deps(), USER, routine.value);
    if (!started.ok) throw new Error(started.code);
    const workoutId = started.value;
    const setIds = getWorkoutView(mockDb, workoutId)!.exercises[0]!.sets.map((s) => s.id);
    expect(setIds).toHaveLength(2);

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <ActiveWorkoutRoute />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    // The first ✓ is the column header; then one per set.
    await typeInto(setIds[0]!, 'weight', '80');
    await typeInto(setIds[0]!, 'reps', '8');
    await press(screen.getAllByText('✓')[1]!);
    await typeInto(setIds[1]!, 'weight', '82,5');
    await typeInto(setIds[1]!, 'reps', '6');
    await press(screen.getAllByText('✓')[2]!);

    mockClock = END;
    await press(screen.getByText('Fullfør'));
    await press(within(screen.getByTestId('finish-summary')).getByText('Fullfør'));

    // Saved on the phone, and still there after a failed sync.
    const logged = [
      [80, 8, true],
      [82.5, 6, true],
    ];
    const local = () =>
      getWorkoutView(mockDb, workoutId)!.exercises[0]!.sets.map((s) => [s.weightKg, s.reps, s.completedAt !== null]);
    expect(getActiveWorkoutId(mockDb, USER)).toBeNull();
    expect(listFinishedWorkoutIds(mockDb, USER)).toEqual([workoutId]);
    expect(local()).toEqual(logged);
    const queued = readOutbox(mockDb).length;
    expect(queued).toBeGreaterThan(0);
    expect((await pushOutbox(mockDb, server.remoteFor(USER), () => mockClock, USER)).offline).toBe(true);
    expect(readOutbox(mockDb)).toHaveLength(queued);
    expect(server.countOf('workouts.workouts')).toBe(0);

    server.setOffline(false);
    const pushed = await pushOutbox(mockDb, server.remoteFor(USER), () => mockClock, USER);

    expect(pushed.failedCode).toBeUndefined();
    expect(readOutbox(mockDb)).toEqual([]);
    expect(new Date(String(server.table('workouts.workouts').get(workoutId)!.ended_at))).toEqual(END);
    expect(setIds.map((id) => server.table('workouts.sets').get(id)).map((s) => [s!.weight_kg, s!.reps, s!.completed_at !== null])).toEqual(
      logged,
    );
    expect(server.publishedWorkouts.map((p) => p.workoutId)).toEqual([workoutId]);
    expect(local()).toEqual(logged);
  });
});
