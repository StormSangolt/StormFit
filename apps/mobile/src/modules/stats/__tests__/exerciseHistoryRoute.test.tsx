import { configure, fireEvent, render, screen, within } from '@testing-library/react-native';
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
} from '@/modules/workout';
import { loadExerciseHistory } from '@/modules/stats';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

// The artwork is decorative and hidden from screen readers on purpose; queries must still see it.
configure({ defaultIncludeHiddenElements: true });

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';

// The route reads the app's database, the signed-in user and the route param; all are stand-ins here.
let mockDb: AppDb;
jest.mock('@/db', () => ({
  get db() {
    return mockDb;
  },
}));
jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } } }),
}));
let mockExerciseId = '';
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({ id: mockExerciseId }),
}));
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

async function seed() {
  mockDb = await createTestDb();
  mockDb
    .insert(exercises)
    .values([
      { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps', primaryMuscles: ['quadriceps'], secondaryMuscles: [] },
      { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps', primaryMuscles: ['chest'], secondaryMuscles: [] },
    ])
    .run();
  let n = 0;
  let clock = new Date('2026-12-01T17:00:00.000Z');
  const deps: RepositoryDeps = {
    db: mockDb,
    now: () => clock,
    newId: () => `00000000-0000-4000-8000-${String(++n + 100).padStart(12, '0')}`,
  };
  const workout = (userId: string, startedAt: string, exerciseId: string, weightKg: number, finish = true) => {
    clock = new Date(startedAt);
    const id = startEmptyWorkout(deps, userId);
    addExercisesToWorkout(deps, userId, id, [exerciseId]);
    updateSet(deps, addSet(deps, getWorkoutView(mockDb, id)!.exercises[0]!.id), { weightKg, reps: 5 }, true);
    if (finish) {
      clock = new Date(new Date(startedAt).getTime() + 60 * 60 * 1000);
      finishWorkout(deps, userId, id);
    }
    return id;
  };
  return {
    older: workout(USER, '2026-12-01T17:00:00.000Z', SQUAT, 100),
    newer: workout(USER, '2026-12-10T17:00:00.000Z', SQUAT, 110),
    benchOnly: workout(USER, '2026-12-12T17:00:00.000Z', BENCH, 80),
    active: workout(USER, '2026-12-14T17:00:00.000Z', SQUAT, 120, false),
    otherUser: workout(OTHER_USER, '2026-12-11T17:00:00.000Z', SQUAT, 130),
  };
}

const openPage = async (exerciseId: string) => {
  mockExerciseId = exerciseId;
  await render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(store)}>
        <ExerciseDetailRoute />
      </PreferencesProvider>
    </I18nextProvider>,
  );
};
const openHistoryTab = () => fireEvent.press(screen.getByRole('radio', { name: 'Historikk' }));
const open = async (exerciseId: string) => {
  await openPage(exerciseId);
  await openHistoryTab();
};

describe('Exercise page history (#46)', () => {
  beforeEach(() => mockPush.mockClear());

  test('Given the page opens on the overview, then the history is not read until its tab is opened (#238)', async () => {
    const { newer } = await seed();
    // Only the history reads with `selectDistinct`.
    const readHistory = jest.spyOn(mockDb, 'selectDistinct');

    await openPage(SQUAT);
    expect(screen.getByText('Squat (Barbell)')).toBeTruthy();
    expect(readHistory).not.toHaveBeenCalled();
    await openHistoryTab();

    expect(readHistory).toHaveBeenCalled();
    expect(screen.getByTestId(`exercise-history-${newer}`)).toBeTruthy();
  });

  test('Given the exercise page, then ExerciseHistoryList shows the exercise’s earlier workouts newest first, read locally', async () => {
    const { older, newer, benchOnly, active, otherUser } = await seed();

    await open(SQUAT);

    const history = within(screen.getByTestId('exercise-detail-history'));
    const rows = history.getAllByTestId(/^exercise-history-(?!pr-)/).map((row) => row.props.testID);
    expect(rows).toEqual([`exercise-history-${newer}`, `exercise-history-${older}`]);
    // 110 kg beat the earlier 100 kg, so it carries the PR tag (#117); the first session does not.
    expect(history.getByTestId(`exercise-history-pr-${newer}-0`)).toBeTruthy();
    expect(history.queryByTestId(`exercise-history-pr-${older}-0`)).toBeNull();
    expect(history.getByText(/110 kg × 5/)).toBeTruthy();
    expect(history.getByText('100 kg × 5')).toBeTruthy();
    for (const hidden of [benchOnly, active, otherUser]) {
      expect(history.queryByTestId(`exercise-history-${hidden}`)).toBeNull();
    }
  });

  test('Given a tap on a workout, then the workout detail (app/workout/[id]) opens', async () => {
    const { newer } = await seed();
    await open(SQUAT);

    await fireEvent.press(screen.getByTestId(`exercise-history-${newer}`));

    expect(mockPush).toHaveBeenCalledWith({ pathname: '/workout/[id]', params: { id: newer, from: 'exercise' } });
  });

  test('Given an exercise without history, then the empty state is shown', async () => {
    await seed();
    mockDb
      .insert(exercises)
      .values([{ id: 'f0000000-0000-4000-8000-000000000003', name: 'Deadlift (Barbell)', type: 'weight_reps', primaryMuscles: [], secondaryMuscles: [] }])
      .run();

    await open('f0000000-0000-4000-8000-000000000003');

    const history = within(screen.getByTestId('exercise-detail-history'));
    expect(history.getByText('Ingen fullførte økter med denne øvelsen ennå.')).toBeTruthy();
    expect(history.queryAllByTestId(/^exercise-history-/)).toHaveLength(0);
  });

  test('Given a long history, when the page reads it, then only the newest sessions up to the limit are loaded', async () => {
    await seed();
    const all = loadExerciseHistory(mockDb, USER, SQUAT);

    const newest = loadExerciseHistory(mockDb, USER, SQUAT, 1);

    expect(all.length).toBeGreaterThan(1);
    expect(newest).toEqual([all[0]]);
  });

  test('Given 100 kg then 110 kg and a window of only the newest session, when the history is read, then 110 kg is still marked PR against the earlier 100 kg', async () => {
    await seed();

    const [newest] = loadExerciseHistory(mockDb, USER, SQUAT, 1);

    expect(newest!.sets[0]!.isPr).toBe(true);
  });
});
