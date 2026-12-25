import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import ActiveWorkoutRoute from '@/app/workout/active';
import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { dbChanges } from '@/db/useDbQuery';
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
import { loadLivePrBaselines, prNoticeForSetChange } from '@/wiring/livePersonalRecords';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const PULL_UP = '00000000-0000-4000-8000-000000000101';
const CHIN_UP = '00000000-0000-4000-8000-000000000102';

// The route reads the app's database, the signed-in user and the app clock; all are stand-ins here.
let mockDb: AppDb;
let mockClock = new Date('2026-12-01T17:00:00.000Z');
let mockIdCounter = 0;
const mockNewId = () => `00000000-0000-4000-8000-${String(++mockIdCounter).padStart(12, '0')}`;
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
      now: () => new Date('2026-12-05T17:00:00.000Z'),
      alarm: { schedule: async () => null, cancel: () => undefined },
    }),
  };
});
jest.mock('@/wiring/saveWorkoutAsRoutine', () => ({
  workoutRoutineSaver: { save: jest.fn(), savedName: () => null },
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

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItemSync: (k) => map.get(k) ?? null,
    setItemSync: (k, v) => void map.set(k, v),
  };
}

const deps = (): RepositoryDeps => ({ db: mockDb, now: () => mockClock, newId: mockNewId });

/** An earlier finished workout with one ticked set for `exerciseId`. */
function finishedWorkoutWith(exerciseId: string, values: { weightKg?: number | null; reps: number }) {
  mockClock = new Date('2026-12-01T17:00:00.000Z');
  const id = startEmptyWorkout(deps(), USER);
  addExercisesToWorkout(deps(), USER, id, [exerciseId]);
  const exercise = getWorkoutView(mockDb, id)!.exercises[0]!;
  const setId = exercise.sets[0]?.id ?? addSet(deps(), exercise.id);
  updateSet(deps(), setId, values, true);
  mockClock = new Date('2026-12-01T17:45:00.000Z');
  expect(finishWorkout(deps(), USER, id).ok).toBe(true);
}

/** A new active workout with `exerciseId` and one empty set; returns the workout and set ids. */
function activeWorkoutWith(exerciseId: string): { workoutId: string; setId: string } {
  mockClock = new Date('2026-12-05T17:00:00.000Z');
  const workoutId = startEmptyWorkout(deps(), USER);
  addExercisesToWorkout(deps(), USER, workoutId, [exerciseId]);
  const exercise = getWorkoutView(mockDb, workoutId)!.exercises[0]!;
  return { workoutId, setId: exercise.sets[0]?.id ?? addSet(deps(), exercise.id) };
}

/** On the phone every write reaches the screen through SQLite's change feed; in Jest it is fed by hand. */
async function deliverDbChanges() {
  await act(async () => {
    for (const table of ['workouts', 'workout_exercises', 'sets']) dbChanges().onChange(table);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const renderRoute = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(memoryStore())}>
        <ActiveWorkoutRoute />
      </PreferencesProvider>
    </I18nextProvider>,
  );

async function tick() {
  mockClock = new Date('2026-12-05T17:10:00.000Z');
  await act(async () => {
    // The first ✓ is the column header; the last is the set's tick button.
    fireEvent.press(screen.getAllByText('✓').at(-1)!);
  });
  await deliverDbChanges();
}

/** Types `text` into a set field and leaves it, as on the phone. */
async function typeInto(input: ReturnType<typeof screen.getByDisplayValue>, text: string) {
  await act(async () => {
    fireEvent.changeText(input, text);
  });
  await act(async () => {
    fireEvent(input, 'endEditing');
  });
  await deliverDbChanges();
}

// Last time's 8 reps is the reps field's placeholder.
const repsField = () => screen.getByPlaceholderText('8');
const prMarks = () => screen.queryAllByLabelText('Personlig rekord');

describe('137 live PR notice for reps without weight in the active workout route', () => {
  beforeEach(async () => {
    mockIdCounter = 0;
    mockDb = await createTestDb();
    mockDb
      .insert(exercises)
      .values([
        { id: PULL_UP, name: 'Pull-ups', type: 'reps_only' },
        { id: CHIN_UP, name: 'Chin-ups', type: 'bodyweight_weighted' },
      ])
      .run();
  });

  test('Given an earlier finished workout with pull-ups 8 reps, when I tick 10 reps without weight in a new workout, then the notice shows «… 10 reps»', async () => {
    finishedWorkoutWith(PULL_UP, { reps: 8 });
    activeWorkoutWith(PULL_UP);
    await renderRoute();

    await typeInto(repsField(), '10');
    await tick();

    expect(prMarks()).toHaveLength(1);
    expect(screen.getByText('Flest reps! Pull-ups: 10 reps')).toBeTruthy();
  });

  test('Given an earlier chin-up set of 8 reps with the extra-weight field empty, when I tick 10 reps with the weight field still empty, then the notice shows «… 10 reps»', async () => {
    finishedWorkoutWith(CHIN_UP, { weightKg: null, reps: 8 });
    activeWorkoutWith(CHIN_UP);
    await renderRoute();

    await typeInto(repsField(), '10');
    await tick();

    expect(prMarks()).toHaveLength(1);
    expect(screen.getByText('Flest reps! Chin-ups: 10 reps')).toBeTruthy();
  });

  test("Given pull-ups 8 reps last time, when I tick the set with last time's 8 reps and then correct it to 10 reps, then the PR mark and the notice «… 10 reps» both show", async () => {
    finishedWorkoutWith(PULL_UP, { reps: 8 });
    activeWorkoutWith(PULL_UP);
    await renderRoute();

    await tick();
    expect(prMarks()).toHaveLength(0);
    expect(screen.queryByTestId('pr-notice')).toBeNull();
    await typeInto(screen.getByDisplayValue('8'), '10');

    expect(prMarks()).toHaveLength(1);
    expect(screen.getByText('Flest reps! Pull-ups: 10 reps')).toBeTruthy();
  });

  test('Given a ticked pull-up set that already is a record, when I correct it to more reps, then no second notice is made', async () => {
    finishedWorkoutWith(PULL_UP, { reps: 8 });
    const { workoutId, setId } = activeWorkoutWith(PULL_UP);
    updateSet(deps(), setId, { reps: 10 }, true);
    const before = getWorkoutView(mockDb, workoutId)!;
    const baselines = loadLivePrBaselines(mockDb, USER, workoutId, [PULL_UP]);

    expect(prNoticeForSetChange(before, baselines, setId, { reps: 11 }, undefined, mockClock)).toBeNull();
  });
});
