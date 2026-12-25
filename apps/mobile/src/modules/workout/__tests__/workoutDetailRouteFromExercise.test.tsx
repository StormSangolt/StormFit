import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import WorkoutDetailRoute from '@/app/workout/[id]';
import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { addExercisesToWorkout, finishWorkout, getWorkoutView, updateSet } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-10T17:00:00.000Z');

// The route reads the app's database, the signed-in user and the route params; all are stand-ins here.
let mockDb: AppDb;
jest.mock('@/db', () => ({
  get db() {
    return mockDb;
  },
}));
jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } } }),
}));
let mockParams: { id: string; from?: string } = { id: '' };
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => mockParams,
}));
// «Tren denne igjen» wiring pulls in the app's storage; not used here.
jest.mock('@/wiring/startRoutine', () => ({ startWorkoutAgainAndOpen: jest.fn() }));
const mockPush = jest.fn();
jest.mock('@/lib/navigation', () => ({
  ...jest.requireActual('@/lib/navigation'),
  safeBack: jest.fn(),
  safePush: (...args: unknown[]) => mockPush(...args),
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

async function savedBenchWorkout(): Promise<string> {
  mockDb = await createTestDb();
  mockDb.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
  let n = 0;
  const deps = { db: mockDb, now: () => T0, newId: () => `00000000-0000-4000-8000-${String(++n + 100).padStart(12, '0')}` };
  const id = startEmptyWorkout(deps, USER);
  addExercisesToWorkout(deps, USER, id, [BENCH]);
  updateSet(deps, getWorkoutView(mockDb, id)!.exercises[0]!.sets[0]!.id, { weightKg: 80, reps: 5 }, true);
  finishWorkout(deps, USER, id);
  return id;
}

const open = (params: { id: string; from?: string }) => {
  mockParams = params;
  return render(
    <I18nextProvider i18n={i18n}>
      <WorkoutDetailRoute />
    </I18nextProvider>,
  );
};

describe('workout detail route and the exercise page (#33)', () => {
  beforeEach(() => mockPush.mockClear());

  test('Given a finished workout opened from history, when I tap bench press, then the exercise page opens', async () => {
    const id = await savedBenchWorkout();
    await open({ id });

    fireEvent.press(screen.getByRole('link', { name: 'Åpne øvelsessiden for Bench Press (Barbell)' }));

    expect(mockPush).toHaveBeenCalledWith({ pathname: '/exercise/[id]', params: { id: BENCH } });
  });

  test('Given a finished workout opened from an exercise page, when I tap the exercise name, then nothing is pushed so the stack cannot loop', async () => {
    const id = await savedBenchWorkout();
    await open({ id, from: 'exercise' });

    expect(screen.queryByRole('link', { name: 'Åpne øvelsessiden for Bench Press (Barbell)' })).toBeNull();
    fireEvent.press(screen.getByText('Bench Press (Barbell)'));

    expect(mockPush).not.toHaveBeenCalled();
  });
});

describe('workout detail from an exercise page during an active workout (#130)', () => {
  const actions = () => [
    screen.queryByRole('button', { name: 'Tren denne igjen' }),
    screen.queryByRole('button', { name: 'Rediger økten' }),
    screen.queryByRole('button', { name: /^Slett økten/ }),
  ];

  const savedWorkoutWithAnotherActive = async () => {
    const id = await savedBenchWorkout();
    let n = 0;
    startEmptyWorkout({ db: mockDb, now: () => T0, newId: () => `00000000-0000-4000-8000-${String(++n + 500).padStart(12, '0')}` }, USER);
    return id;
  };

  test('Given an active workout, when the detail is opened from an exercise page, then repeat, edit and delete are hidden', async () => {
    const id = await savedWorkoutWithAnotherActive();
    await open({ id, from: 'exercise' });

    expect(actions()).toEqual([null, null, null]);
    expect(screen.getByText('Bench Press (Barbell)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lagre som rutine' })).toBeTruthy();
  });

  test('Given no active workout, when the detail is opened from an exercise page, then repeat, edit and delete are shown', async () => {
    const id = await savedBenchWorkout();
    await open({ id, from: 'exercise' });

    actions().forEach((action) => expect(action).not.toBeNull());
  });

  test('Given an active workout, when the detail is opened from history, then repeat, edit and delete are shown', async () => {
    const id = await savedWorkoutWithAnotherActive();
    await open({ id });

    actions().forEach((action) => expect(action).not.toBeNull());
  });
});
