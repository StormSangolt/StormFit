import type { SupabaseClient } from '@supabase/supabase-js';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Text } from 'react-native';

import HomeRoute from '@/app/(tabs)/index';
import { defaultNS, resources } from '@/i18n/resources';
import { notify } from '@/lib/ErrorView';
import { resetNavigationGuard } from '@/lib/navigation';
import { createPreferencesStore, PreferencesProvider } from '@/lib/preferences';
import { FEED_LIMIT, loadFeed, SOCIAL_ERRORS } from '@/modules/social';

const ME = '00000000-0000-4000-8000-000000000001';
const OLA = '00000000-0000-4000-8000-000000000002';
const WORKOUT = '00000000-0000-4000-8000-0000000000a1';
const OLA_WORKOUT = {
  workout_id: WORKOUT,
  started_at: '2026-12-24T10:00:00+00:00',
  ended_at: '2026-12-24T11:12:20+00:00',
  notes: 'Tung dag',
  summary: {
    totalSets: 7,
    totalVolumeKg: 4312.5,
    exercises: [
      { exerciseId: '00000000-0000-4000-8000-0000000000e1', name: 'Bench Press', sets: 4 },
      { exerciseId: '00000000-0000-4000-8000-0000000000e2', name: 'Pull Up', sets: 3 },
      { exerciseId: '00000000-0000-4000-8000-0000000000e3', name: 'Plank', sets: 0 },
    ],
  },
  author: { id: OLA, username: 'ola', display_name: 'Ola Nordmann', is_private: false },
};
const NO_NETWORK = { data: null, error: { message: 'Network request failed' }, status: 0 };
const answered = (data: unknown) => ({ data, error: null, status: 200 });

let mockOffline = false;
let mockAnswer: unknown;
/** Set to hold the next answers back until the test releases them. */
let mockHeld: ((answer: unknown) => void)[] | null = null;
const mockCalls: unknown[][] = [];

jest.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) =>
      (mockHeld ? new Promise((release) => mockHeld!.push(release)) : Promise.resolve(mockAnswer)).then(resolve),
  };
  for (const method of ['schema', 'from', 'select', 'neq', 'eq', 'order', 'limit', 'maybeSingle']) {
    chain[method] = (...args: unknown[]) => (mockCalls.push([method, ...args]), chain);
  }
  return { supabase: chain };
});
jest.mock('@/lib/ErrorView', () => ({ ...jest.requireActual('@/lib/ErrorView'), notify: jest.fn() }));
jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } }, offline: mockOffline }),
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
  WeekWeather: jest.requireActual('@/modules/profile/WeekWeather').WeekWeather,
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

async function openHome() {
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
      'users/[id]': () => <Text testID="profile-route">profile</Text>,
      calendar: () => <Text testID="calendar-route">calendar</Text>,
    },
    { initialUrl: '/' },
  );
  await settle();
}

async function pullDown() {
  await act(async () => void screen.getByTestId('feed').props.refreshControl.props.onRefresh());
  await settle();
}

beforeEach(() => {
  jest.useFakeTimers();
  resetNavigationGuard();
  jest.mocked(notify).mockClear();
  mockCalls.length = 0;
  mockOffline = false;
  mockHeld = null;
  mockAnswer = answered([]);
});
afterEach(() => jest.useRealTimers());

describe('#11 loadFeed', () => {
  test('Given workouts in the feed, then the newest are read from the feed, without my own', async () => {
    mockAnswer = answered([OLA_WORKOUT]);
    expect(await loadFeed(client(), ME)).toEqual({
      ok: true,
      value: [
        {
          workoutId: WORKOUT,
          author: { id: OLA, username: 'ola', displayName: 'Ola Nordmann', isPrivate: false, avatarPath: null },
          endedAt: new Date('2026-12-24T11:12:20Z'),
          durationMin: 72,
          notes: 'Tung dag',
          sets: 7,
          volumeKg: 4312.5,
          exercises: [
            { name: 'Bench Press', sets: 4 },
            { name: 'Pull Up', sets: 3 },
          ],
        },
      ],
    });
    expect(mockCalls).toContainEqual(['from', 'feed_items']);
    expect(mockCalls).toContainEqual(['neq', 'user_id', ME]);
    expect(mockCalls).toContainEqual(['order', 'ended_at', { ascending: false }]);
    expect(mockCalls).toContainEqual(['limit', FEED_LIMIT]);
  });

  test('Given a row with an empty summary, then the feed still loads', async () => {
    mockAnswer = answered([{ ...OLA_WORKOUT, summary: {} }]);
    expect(await loadFeed(client(), ME)).toMatchObject({ ok: true, value: [{ sets: 0, volumeKg: 0, exercises: [] }] });
  });

  test('Given the server refuses, then the answer is the feed error', async () => {
    mockAnswer = { data: null, error: { code: '42501' }, status: 403 };
    expect(await loadFeed(client(), ME)).toEqual({ ok: false, code: SOCIAL_ERRORS.feedFailed.code });
  });
});

describe('#11 the feed on Hjem', () => {
  test('Given I follow ola who just finished a workout, when I pull to refresh Hjem, then it shows with duration, volume, exercises and note', async () => {
    await openHome();
    expect(screen.getByText('Økter fra folk du følger dukker opp her.')).toBeTruthy();

    mockAnswer = answered([OLA_WORKOUT]);
    await pullDown();
    expect(screen.getByText('Ola Nordmann')).toBeTruthy();
    expect(screen.getByText('Tung dag')).toBeTruthy();
    expect(screen.getByText(/^1 t 12 min · ca\. 4\s310 kg · 7 sett$/)).toBeTruthy();
    expect(screen.getByText('4 × Bench Press')).toBeTruthy();
    expect(screen.getByText('3 × Pull Up')).toBeTruthy();
    expect(screen.queryByText(/Plank/)).toBeNull();
    expect(screen.queryByText('Økter fra folk du følger dukker opp her.')).toBeNull();
    expect(screen.getByTestId('feed').props.refreshControl.props.refreshing).toBe(false);
  });

  test('Given two workouts this week, when Hjem opens, then it shows the weather and a press opens the calendar', async () => {
    await openHome();
    expect(screen.getByText('Bris')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('week-weather'));
    await settle();
    expect(screen.getByTestId('calendar-route')).toBeTruthy();
  });

  test('Given a workout without weights or a note, then no volume is shown', async () => {
    mockAnswer = answered([
      { ...OLA_WORKOUT, notes: null, ended_at: '2026-12-24T10:30:00+00:00', summary: { totalSets: 1, totalVolumeKg: 0, exercises: [] } },
    ]);
    await openHome();
    expect(screen.getByText('30 min · 1 sett')).toBeTruthy();
  });

  test('Given no network, when Hjem opens, then the page is usable with a normal error, and «Prøv igjen» loads the feed', async () => {
    mockAnswer = NO_NETWORK;
    await openHome();
    expect(screen.getByTestId('home-find-people')).toBeTruthy();
    expect(screen.getByText('Får ikke kontakt')).toBeTruthy();
    expect(screen.getByText(/SP-SOCIAL-001/)).toBeTruthy();

    mockAnswer = answered([OLA_WORKOUT]);
    await fireEvent.press(screen.getByTestId('social-retry'));
    await settle();
    expect(screen.getByText('Ola Nordmann')).toBeTruthy();
  });

  test('Given the server has not answered, when Hjem opens, then the page is already there', async () => {
    mockHeld = [];
    await openHome();
    expect(screen.getByText('Hjem')).toBeTruthy();
    expect(screen.getByTestId('feed-loading')).toBeTruthy();
  });

  test('Given the feed is shown, when a refresh fails, then the workouts stay and I am told', async () => {
    mockAnswer = answered([OLA_WORKOUT]);
    await openHome();
    mockAnswer = NO_NETWORK;
    await pullDown();
    expect(screen.getByText('Ola Nordmann')).toBeTruthy();
    expect(notify).toHaveBeenCalledWith('Fikk ikke oppdatert feeden (SP-SOCIAL-001).');
    expect(screen.getByTestId('feed').props.refreshControl.props.refreshing).toBe(false);
  });

  test('Given an earlier request answers last, then it does not replace the newest feed', async () => {
    mockHeld = [];
    await openHome();
    await pullDown();
    const [first, second] = mockHeld;
    second!(answered([OLA_WORKOUT]));
    await settle();
    first!(answered([]));
    await settle();
    expect(screen.getByText('Ola Nordmann')).toBeTruthy();
  });

  test('Given a workout in the feed, when I press the name, then the profile opens', async () => {
    mockAnswer = answered([OLA_WORKOUT]);
    await openHome();
    await fireEvent.press(screen.getByTestId(`feed-user-${WORKOUT}`));
    await settle();
    expect(screen.getByTestId('profile-route')).toBeTruthy();
  });

  test('Given a build without a server, then Hjem never asks for the feed', async () => {
    mockOffline = true;
    await openHome();
    expect(screen.getByText('Økter fra folk du følger dukker opp her.')).toBeTruthy();
    expect(mockCalls).toEqual([]);
  });
});
