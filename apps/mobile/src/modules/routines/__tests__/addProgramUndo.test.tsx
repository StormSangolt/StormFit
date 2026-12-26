import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import WorkoutTab from '@/app/(tabs)/workout';
import type { AppDb } from '@/db';
import { defaultNS, resources } from '@/i18n/resources';
import { seedExerciseLibrary } from '@/modules/exercises';
import { listRoutines } from '@/modules/routines';
import { createTestDb } from '@/test/createTestDb';
import { TEMPLATE_TEST_LIBRARY } from '@/test/templateLibrary';

const USER = '00000000-0000-4000-8000-000000000001';

let mockDb: AppDb;
let mockIds = 0;

jest.mock('@/lib/repositoryDeps', () => ({
  repositoryDeps: {
    get db() {
      return mockDb;
    },
    now: () => new Date('2026-12-22T12:00:00.000Z'),
    newId: () => `00000000-0000-4000-8000-${String(++mockIds).padStart(12, '0')}`,
  },
}));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), useIsFocused: () => true }));
jest.mock('@/modules/auth', () => ({ useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } } }) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/wiring/startRoutine', () => ({ startEmptyAndOpen: jest.fn(), startRoutineAndOpen: jest.fn() }));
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

describe('110 confirmation and undo', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    mockDb = await createTestDb();
    seedExerciseLibrary(mockDb, TEMPLATE_TEST_LIBRARY);
  });
  afterEach(() => jest.useRealTimers());

  it('Given I add the whole program, then I see how many routines were added, and «Angre» removes them', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutTab />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByTestId('routine-template-add-program-pushPullLegs'));
    expect(screen.getByText('3 rutiner lagt til')).toBeTruthy();
    expect(listRoutines(mockDb, USER)).toHaveLength(3);

    await fireEvent.press(screen.getByRole('button', { name: 'Angre' }));
    expect(listRoutines(mockDb, USER)).toEqual([]);
    expect(screen.queryByText('3 rutiner lagt til')).toBeNull();
    await act(async () => jest.runOnlyPendingTimers());
  });

  it('Given the programs are below my routines, when routines are added, then the scroll view keeps the programs in place, but not during «Angre» (#375)', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutTab />
      </I18nextProvider>,
    );

    // The native scroll view holds a direct child still, so the programs may not share a wrapper with the routines.
    expect(screen.getByTestId('workout-home-scroll').props.maintainVisibleContentPosition).toEqual({ minIndexForVisible: 0 });
    await fireEvent.press(screen.getByTestId('routine-template-add-program-pushPullLegs'));
    await fireEvent.press(screen.getByRole('button', { name: 'Angre' }));
    expect(screen.getByTestId('workout-home-scroll').props.maintainVisibleContentPosition).toBeUndefined();
    await fireEvent(screen.getByTestId('workout-home-scroll'), 'contentSizeChange', 400, 900);
    expect(screen.getByTestId('workout-home-scroll').props.maintainVisibleContentPosition).toEqual({ minIndexForVisible: 0 });
    await act(async () => jest.runOnlyPendingTimers());
    expect(within(screen.getByTestId('routine-list')).queryByTestId('routine-templates')).toBeNull();
    expect(screen.getByTestId('routine-templates')).toBeTruthy();
  });
});
