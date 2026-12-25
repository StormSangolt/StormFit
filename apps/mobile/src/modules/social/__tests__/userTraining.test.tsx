import type { SupabaseClient } from '@supabase/supabase-js';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Text } from 'react-native';

import UserProfileRoute from '@/app/users/[id]';
import { defaultNS, resources } from '@/i18n/resources';
import { resetNavigationGuard } from '@/lib/navigation';
import { createPreferencesStore, PreferencesProvider } from '@/lib/preferences';
import { loadProfileStats, loadUserWorkouts, recentWeekStarts, SOCIAL_ERRORS, WORKOUTS_PAGE } from '@/modules/social';

const OLA = '00000000-0000-4000-8000-000000000002';
const NOW = new Date(2026, 11, 24, 12, 0); // a Thursday
const answered = (data: unknown) => ({ data, error: null, status: 200 });
const NO_NETWORK = { data: null, error: { message: 'Network request failed' }, status: 0 };

const workoutId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** Workout `n`: a higher number is older, and the times have microseconds like in Postgres. */
const row = (n: number) => ({
  workout_id: workoutId(n),
  started_at: new Date(Date.UTC(2026, 11, 24 - n, 10)).toISOString(),
  ended_at: `${new Date(Date.UTC(2026, 11, 24 - n, 11)).toISOString().slice(0, 19)}.123456+00:00`,
  notes: `Note ${n}`,
  summary: { totalSets: 3, totalVolumeKg: 1500, exercises: [] },
  author: { id: OLA, username: 'ola', display_name: 'Ola Nordmann', is_private: false },
});
const page = (from: number, count: number) => answered(Array.from({ length: count }, (_, i) => row(from + i)));
const STATS = {
  workouts: 124,
  volumeKg: 42345.5,
  weeks: [1, 2, 0, 3, 2, 2, 4, 1],
  exercises: [
    { exerciseId: 'press', name: 'Bench Press', workouts: 24, heaviest: { weightKg: 102.5, reps: 5 }, mostReps: { weightKg: 40, reps: 15 } },
    { exerciseId: 'pull', name: 'Pull Up', workouts: 1, heaviest: null, mostReps: { weightKg: null, reps: 12 } },
    { exerciseId: 'run', name: 'Running', workouts: 1, heaviest: null, mostReps: null },
  ],
};

let mockProfile: unknown;
let mockFollow: unknown;
let mockStats: unknown;
/** Answers for the workouts, one per request; the last one is used again. */
let mockPages: unknown[];
const mockCalls: unknown[][] = [];

jest.mock('@/lib/supabase', () => {
  const query = (answer: () => unknown) => {
    const chain: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
    };
    for (const method of ['select', 'eq', 'neq', 'or', 'order', 'limit', 'maybeSingle', 'upsert', 'delete']) {
      chain[method] = (...args: unknown[]) => (mockCalls.push([method, ...args]), chain);
    }
    return chain;
  };
  const schema = {
    from: (table: string) => {
      mockCalls.push(['from', table]);
      if (table === 'profiles') return query(() => mockProfile);
      if (table === 'follows') return query(() => mockFollow);
      return query(() => (mockPages.length > 1 ? mockPages.shift() : mockPages[0]));
    },
    rpc: (...args: unknown[]) => (mockCalls.push(['rpc', ...args]), query(() => mockStats)),
  };
  return { supabase: { schema: () => schema } };
});
jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } }, offline: false }),
}));
// expo-router's own test mocks would replace the Reanimated stand-in from jestSetup.ts.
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

async function openOla(status: 'accepted' | 'pending' | null, isPrivate = false) {
  mockProfile = answered({ id: OLA, username: 'ola', display_name: 'Ola Nordmann', is_private: isPrivate });
  mockFollow = answered(status && { status });
  await renderRouter(
    {
      _layout: () => (
        <I18nextProvider i18n={i18n}>
          <PreferencesProvider store={store}>
            <Stack screenOptions={{ headerShown: false }} />
          </PreferencesProvider>
        </I18nextProvider>
      ),
      index: () => null,
      'users/[id]': UserProfileRoute,
      'feed/[id]': () => <Text testID="workout-route">workout</Text>,
    },
    { initialUrl: `/users/${OLA}` },
  );
  await settle();
}

const press = async (label: string) => {
  await fireEvent.press(screen.getByText(label));
  await settle();
};
const scrollToEnd = async () => {
  await act(async () => void screen.getByTestId('user-profile').props.onEndReached?.({ distanceFromEnd: 0 }));
  await settle();
};
const askedForTraining = () => mockCalls.some(([method, name]) => method === 'rpc' || name === 'feed_items');

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  resetNavigationGuard();
  mockCalls.length = 0;
  mockStats = answered(STATS);
  mockPages = [page(1, 2)];
});
afterEach(() => jest.useRealTimers());

describe('#271 what is asked for', () => {
  test('Given a full page, then the next one starts exactly after its last workout', async () => {
    mockPages = [page(1, WORKOUTS_PAGE)];
    const first = await loadUserWorkouts(client(), OLA, null);
    if (!first.ok) throw new Error(first.code);
    expect(first.value.items).toHaveLength(WORKOUTS_PAGE);
    expect(first.value.next).toEqual({ endedAt: '2026-12-04T11:00:00.123456+00:00', workoutId: workoutId(20) });
    expect(mockCalls).toContainEqual(['eq', 'user_id', OLA]);
    expect(mockCalls).toContainEqual(['neq', 'visibility', 'private']);
    expect(mockCalls.some(([method]) => method === 'or')).toBe(false);

    await loadUserWorkouts(client(), OLA, first.value.next);
    expect(mockCalls).toContainEqual([
      'or',
      `ended_at.lt."2026-12-04T11:00:00.123456+00:00",and(ended_at.eq."2026-12-04T11:00:00.123456+00:00",workout_id.gt.${workoutId(20)})`,
    ]);
  });

  test('Given fewer workouts than a page, then there is no next page', async () => {
    expect(await loadUserWorkouts(client(), OLA, null)).toMatchObject({ ok: true, value: { next: null } });
  });

  test('Given a Thursday, a Sunday and a Monday, then the weeks start on Mondays at local midnight, also over new year', () => {
    expect(recentWeekStarts(NOW, 2)).toEqual([new Date(2026, 11, 14), new Date(2026, 11, 21)]);
    expect(recentWeekStarts(new Date(2026, 11, 27, 23, 59), 1)).toEqual([new Date(2026, 11, 21)]);
    expect(recentWeekStarts(new Date(2027, 0, 4), 2)).toEqual([new Date(2026, 11, 28), new Date(2027, 0, 4)]);
  });

  test('Given the numbers, then the server counts them for the last 30 days and 8 weeks', async () => {
    const stats = await loadProfileStats(client(), OLA, NOW);
    expect(mockCalls).toEqual([
      [
        'rpc',
        'profile_stats',
        {
          p_user_id: OLA,
          p_volume_since: new Date(NOW.getTime() - 30 * 86_400_000).toISOString(),
          p_week_starts: recentWeekStarts(NOW, 8).map((start) => start.toISOString()),
        },
      ],
    ]);
    if (!stats.ok) throw new Error(stats.code);
    expect(stats.value.weeks[7]).toEqual({ start: new Date(2026, 11, 21), workouts: 1 });
  });

  test('Given the server refuses, then the answer is the error for the numbers', async () => {
    mockStats = { data: null, error: { code: 'PGRST202' }, status: 404 };
    expect(await loadProfileStats(client(), OLA, NOW)).toEqual({ ok: false, code: SOCIAL_ERRORS.statsFailed.code });
  });
});

describe('#271 workouts and numbers on a profile', () => {
  test('Given I follow ola, when I open the profile, then I see the workouts and totals, and can open a workout', async () => {
    await openOla('accepted');
    expect(screen.getByText('124')).toBeTruthy();
    expect(screen.getByText('Ca. volum, 30 dager')).toBeTruthy();
    expect(screen.getByText(/^42\s300 kg$/)).toBeTruthy();
    expect(screen.getByText('Note 1')).toBeTruthy();
    expect(screen.getByText('Note 2')).toBeTruthy();
    // The name is at the top of the page, not on every workout.
    expect(screen.getAllByText('Ola Nordmann')).toHaveLength(1);

    await fireEvent.press(screen.getByTestId(`feed-open-${workoutId(1)}`));
    await settle();
    expect(screen.getByTestId('workout-route')).toBeTruthy();
  });

  test('Given the statistics, then the most trained exercises show with their records', async () => {
    await openOla('accepted');
    await press('Statistikk');
    expect(screen.getByText('Økter per uke')).toBeTruthy();
    expect(screen.queryByText('Note 1')).toBeNull();
    expect(screen.getByText('24 økter')).toBeTruthy();
    expect(screen.getByText('Tyngste vekt: 102,5 kg × 5')).toBeTruthy();
    expect(screen.getByText('Flest reps: 15 (40 kg)')).toBeTruthy();
    expect(screen.getByText('Flest reps: 12')).toBeTruthy();
    expect(screen.getByText('Running')).toBeTruthy();
    expect(screen.getAllByText(/^Tyngste vekt/)).toHaveLength(1);
    await press('Økter');
    expect(screen.getByText('Note 1')).toBeTruthy();
  });

  test('Given more workouts than a page, when I scroll down, then the next ones come after, each once', async () => {
    // The second page starts with one that was also on the first.
    mockPages = [page(1, WORKOUTS_PAGE), page(WORKOUTS_PAGE, 3)];
    await openOla('accepted');
    await scrollToEnd();
    const ids = (screen.getByTestId('user-profile').props.data as { workout: { workoutId: string } }[]).map((r) => r.workout.workoutId);
    expect(ids).toEqual(Array.from({ length: WORKOUTS_PAGE + 2 }, (_, i) => workoutId(i + 1)));
  });

  test('Given no network while scrolling, then the workouts stay, and «Prøv igjen» gets the rest', async () => {
    mockPages = [page(1, WORKOUTS_PAGE), NO_NETWORK, page(WORKOUTS_PAGE + 1, 1)];
    await openOla('accepted');
    await scrollToEnd();
    await scrollToEnd();
    expect(screen.getByText(/SP-SOCIAL-001/)).toBeTruthy();
    expect(screen.getByText('Note 1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('user-more-retry'));
    await settle();
    expect(screen.queryByText(/SP-SOCIAL-001/)).toBeNull();
    expect(screen.getByTestId('user-profile').props.data).toHaveLength(WORKOUTS_PAGE + 1);
  });

  test('Given I do not follow ola, then a short text says when the workouts show, and nothing is asked for', async () => {
    await openOla(null);
    expect(screen.getByText('Øktene vises når du følger Ola Nordmann.')).toBeTruthy();
    expect(askedForTraining()).toBe(false);

    mockFollow = answered([{ status: 'accepted' }]);
    await press('Følg');
    expect(screen.queryByText('Øktene vises når du følger Ola Nordmann.')).toBeNull();
    expect(screen.getByText('Note 1')).toBeTruthy();

    mockFollow = answered(null);
    await press('Slutt å følge');
    expect(screen.queryByText('Note 1')).toBeNull();
    expect(screen.queryByText('124')).toBeNull();
  });

  test('Given a private profile, then the workouts show only after ola accepted me', async () => {
    await openOla('pending', true);
    expect(screen.getByText('Forespørselen er sendt. Øktene vises først når den er godtatt.')).toBeTruthy();
    expect(askedForTraining()).toBe(false);
  });

  test('Given a private profile that accepted me, then it looks the same as an open one', async () => {
    await openOla('accepted', true);
    expect(screen.getByText('Note 1')).toBeTruthy();
    expect(screen.getByText('124')).toBeTruthy();
  });

  test('Given ola has no workouts I may see, then it says so without numbers', async () => {
    mockPages = [page(1, 0)];
    await openOla('accepted');
    expect(screen.getByText('Ingen økter å vise ennå.')).toBeTruthy();
    expect(screen.queryByText('Økter totalt')).toBeNull();
  });

  test('Given the network goes after the profile is read, then the usual error shows and «Prøv igjen» loads it', async () => {
    mockStats = NO_NETWORK;
    await openOla('accepted');
    expect(screen.getByText('Ola Nordmann')).toBeTruthy();
    expect(screen.getByText('Får ikke kontakt')).toBeTruthy();
    expect(screen.getByText(/SP-SOCIAL-001/)).toBeTruthy();

    mockStats = answered(STATS);
    await fireEvent.press(screen.getByTestId('social-retry'));
    await settle();
    expect(screen.getByText('Note 1')).toBeTruthy();
  });
});
