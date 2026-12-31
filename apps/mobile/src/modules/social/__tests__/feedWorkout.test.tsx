import type { SupabaseClient } from '@supabase/supabase-js';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Text } from 'react-native';

import HomeRoute from '@/app/(tabs)/index';
import FeedWorkoutRoute from '@/app/feed/[id]';
import { defaultNS, resources } from '@/i18n/resources';
import { resetNavigationGuard } from '@/lib/navigation';
import { createPreferencesStore, PreferencesProvider } from '@/lib/preferences';
import { loadFeedWorkout, SOCIAL_ERRORS } from '@/modules/social';

const WORKOUT = '00000000-0000-4000-8000-0000000000a1';
const values = { weightKg: null, reps: null, durationS: null, distanceM: null };
const FEED_ROW = {
  workout_id: WORKOUT,
  started_at: '2026-12-24T10:00:00+00:00',
  ended_at: '2026-12-24T11:12:20+00:00',
  notes: 'Tung dag',
  summary: { totalSets: 6, totalVolumeKg: 4312.5, exercises: [{ exerciseId: '00000000-0000-4000-8000-0000000000e1', name: 'Bench Press', sets: 2 }] },
  author: { id: '00000000-0000-4000-8000-000000000002', username: 'ola', display_name: 'Ola Nordmann', is_private: false },
};
const EXERCISES = [
  {
    exerciseId: '00000000-0000-4000-8000-0000000000e1',
    name: 'Bench Press',
    type: 'weight_reps',
    sets: [
      { ...values, kind: 'warmup', weightKg: 60, reps: 10 },
      { ...values, kind: 'normal', weightKg: 102.5, reps: 5 },
      { ...values, kind: 'drop', weightKg: 80, reps: 8 },
    ],
  },
  { exerciseId: '00000000-0000-4000-8000-0000000000e2', name: 'Pull Up', type: 'bodyweight_weighted', sets: [{ ...values, kind: 'normal', reps: 12 }] },
  { exerciseId: '00000000-0000-4000-8000-0000000000e3', name: 'Assisted Dip', type: 'bodyweight_assisted', sets: [{ ...values, kind: 'normal', weightKg: 20, reps: 8 }] },
  { exerciseId: '00000000-0000-4000-8000-0000000000e4', name: 'Running', type: 'distance_duration', sets: [{ ...values, kind: 'normal', distanceM: 5000, durationS: 1500 }] },
  { exerciseId: '00000000-0000-4000-8000-0000000000e5', name: 'Stairs', type: 'floors_duration', sets: [{ ...values, kind: 'normal', reps: 40, durationS: 600 }] },
];
const answered = (data: unknown) => ({ data, error: null, status: 200 });
const NO_NETWORK = { data: null, error: { message: 'Network request failed' }, status: 0 };

let mockFeed: unknown;
let mockWorkout: unknown;
const mockCalls: unknown[][] = [];

jest.mock('@/lib/supabase', () => {
  const query = (answer: () => unknown) => {
    const chain: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
    };
    for (const method of ['schema', 'from', 'select', 'neq', 'eq', 'order', 'limit']) {
      chain[method] = (...args: unknown[]) => (mockCalls.push([method, ...args]), chain);
    }
    chain.maybeSingle = () => query(() => mockWorkout);
    return chain;
  };
  return { supabase: query(() => mockFeed) };
});
jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } }, offline: false }),
}));
// expo-router's own test mocks would replace the Reanimated stand-in from jestSetup.ts.
// Home's question about a username has its own test (#358).
jest.mock('expo-sqlite', () => ({
  ...jest.requireActual('expo-sqlite'),
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));
jest.mock('@/db', () => ({ db: {} }));
jest.mock('@/modules/profile', () => ({
  UsernamePrompt: () => null,
  WeekWeather: () => null,
  loadWeekSummary: () => ({ workoutCount: 2 }),
  localDateKey: () => '2026-12-24',
}));
jest.mock('expo-router/build/testing-library/mocks', () => ({}));

const client = () => jest.requireMock('@/lib/supabase').supabase as SupabaseClient;

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});
const store = createPreferencesStore({ getItemSync: () => null, setItemSync: () => undefined });

const settle = () => act(async () => void (await jest.advanceTimersByTimeAsync(400)));

async function open(initialUrl: string) {
  await renderRouter(
    {
      _layout: () => (
        <I18nextProvider i18n={i18n}>
          <PreferencesProvider store={store}>
            <Stack screenOptions={{ headerShown: false }} />
          </PreferencesProvider>
        </I18nextProvider>
      ),
      index: HomeRoute,
      'feed/[id]': FeedWorkoutRoute,
      'users/[id]': () => <Text testID="profile-route">profile</Text>,
    },
    { initialUrl },
  );
  await settle();
}

/** Each set as its texts: the number, the values and the kind. */
const shownSets = () =>
  screen.getAllByTestId('feed-workout-set').map((row) =>
    within(row).getAllByText(/.+/).map((text) => text.props.children as unknown).filter((text) => text !== '').join(' | '),
  );

beforeEach(() => {
  jest.useFakeTimers();
  resetNavigationGuard();
  mockCalls.length = 0;
  mockFeed = answered([FEED_ROW]);
  mockWorkout = answered({ ...FEED_ROW, exercises: EXERCISES });
});
afterEach(() => jest.useRealTimers());

describe('#270 a workout opened from the feed', () => {
  test('Given a workout in the feed, when I press it, then it opens with exercises, sets, note, duration and volume', async () => {
    await open('/');
    await fireEvent.press(screen.getByTestId(`feed-open-${WORKOUT}`));
    await settle();
    expect(mockCalls).toContainEqual(['eq', 'workout_id', WORKOUT]);
    expect(screen.getByText('Økt')).toBeTruthy();
    expect(screen.getAllByText('Tung dag').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^1 t 12 min · ca\. 4\s310 kg · 6 sett$/).length).toBeGreaterThan(0);
    expect(screen.getByText('Assisted Dip')).toBeTruthy();
    expect(shownSets()).toEqual([
      '60 kg × 10 | Oppvarming',
      '1 | 102,5 kg × 5',
      '2 | 80 kg × 8 | Dropsett',
      '1 | 12 reps',
      '1 | −20 kg × 8',
      '1 | 5 km × 25:00',
      '1 | 40 etasjer · 10:00',
    ]);
  });

  test('Given the feed, then it never asks for the sets, which an older server does not have', async () => {
    await open('/');
    expect(mockCalls.filter(([method]) => method === 'select').map(([, columns]) => columns)).toEqual([expect.not.stringContaining(', exercises')]);
  });

  test('Given a workout that is private or deleted, then a calm page says it does not exist', async () => {
    mockWorkout = answered(null);
    await open(`/feed/${WORKOUT}`);
    expect(screen.getByText('Økten finnes ikke')).toBeTruthy();
    expect(screen.queryByTestId('social-retry')).toBeNull();
  });

  test('Given no network, then the normal error shows, and «Prøv igjen» opens the workout', async () => {
    mockWorkout = NO_NETWORK;
    await open(`/feed/${WORKOUT}`);
    expect(screen.getByText('Får ikke kontakt')).toBeTruthy();
    expect(screen.getByText(/SP-SOCIAL-001/)).toBeTruthy();

    mockWorkout = answered({ ...FEED_ROW, exercises: EXERCISES });
    await fireEvent.press(screen.getByTestId('social-retry'));
    await settle();
    expect(screen.getByText('Bench Press')).toBeTruthy();
  });

  test('Given a workout whose sets have not arrived, then the exercises show with the number of sets', async () => {
    mockWorkout = answered({ ...FEED_ROW, exercises: null });
    await open(`/feed/${WORKOUT}`);
    expect(screen.getByText('2 × Bench Press')).toBeTruthy();
    expect(screen.getByText('Settene kan ikke vises for denne økten ennå.')).toBeTruthy();
  });

  test('Given an open workout, when I press the name, then the profile opens', async () => {
    await open(`/feed/${WORKOUT}`);
    await fireEvent.press(screen.getByTestId(`feed-user-${WORKOUT}`));
    await settle();
    expect(screen.getByTestId('profile-route')).toBeTruthy();
  });

  test('Given the server refuses, then the answer is the feed error', async () => {
    mockWorkout = { data: null, error: { code: '42501' }, status: 403 };
    expect(await loadFeedWorkout(client(), WORKOUT)).toEqual({ ok: false, code: SOCIAL_ERRORS.feedFailed.code });
  });
});
