import { act, fireEvent, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Text } from 'react-native';

import HomeRoute from '@/app/(tabs)/index';
import UserProfileRoute from '@/app/users/[id]';
import UserSearchRoute from '@/app/users/index';
import FollowRequestsRoute from '@/app/users/requests';
import { defaultNS, resources } from '@/i18n/resources';
import { resetNavigationGuard } from '@/lib/navigation';
import { createPreferencesStore, PreferencesProvider } from '@/lib/preferences';

const OLA = { id: '00000000-0000-4000-8000-000000000002', username: 'ola', display_name: 'Ola Nordmann', is_private: false };
const OLGA = { id: '00000000-0000-4000-8000-000000000003', username: 'olga', display_name: null, is_private: true };

const ME = { id: '00000000-0000-4000-8000-000000000001', username: 'olav', display_name: 'Olav Meg', is_private: false };

type Row = typeof OLA | typeof OLGA;
type Answer = { data: unknown; error: { message: string } | null; status: number };

let mockOffline = false;
let mockHasNetwork = true;
let mockRequests: { follower: Row }[] = [];
/** Set to hold answers back until the test releases them, keyed by the LIKE pattern. */
let mockHeld: Map<string, () => void> | null = null;

function mockAnswer(filters: { like?: string; eq?: string }): Answer {
  if (!mockHasNetwork) return { data: null, error: { message: 'Network request failed' }, status: 0 };
  const rows: Row[] = [OLA, OLGA, ME];
  if (filters.eq) return { data: rows.find((r) => r.id === filters.eq) ?? null, error: null, status: 200 };
  // The feed on Hjem has neither filter; it is tested in feed.test.tsx.
  if (!filters.like) return { data: [], error: null, status: 200 };
  const start = filters.like.replace('%', '');
  return { data: rows.filter((r) => r.username.startsWith(start)), error: null, status: 200 };
}

jest.mock('@/lib/supabase', () => ({
  supabase: {
    schema: () => ({
      from: (table: string) => {
        const filters: { like?: string; eq?: string; list?: boolean } = {};
        const chain = {
          select: () => chain,
          neq: () => chain,
          order: () => chain,
          limit: () => ((filters.list = true), chain),
          maybeSingle: () => chain,
          like: (_: string, pattern: string) => ((filters.like = pattern), chain),
          eq: (_: string, id: string) => ((filters.eq = id), chain),
          then: (resolve: (value: unknown) => unknown) => {
            // Nobody is followed here; following is tested in follow.test.tsx. A list means the requests to the user.
            if (table === 'follows') {
              return Promise.resolve({ data: filters.list ? mockRequests : null, error: null, status: 200 }).then(resolve);
            }
            const held = mockHeld;
            if (!held) return Promise.resolve(mockAnswer(filters)).then(resolve);
            return new Promise<void>((release) => held.set(filters.like!, release)).then(() => resolve(mockAnswer(filters)));
          },
        };
        return chain;
      },
    }),
  },
}));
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
  WeekWeather: () => null,
  loadWeekSummary: () => ({ workoutCount: 2 }),
  localDateKey: () => '2026-12-24',
}));
jest.mock('expo-router/build/testing-library/mocks', () => ({}));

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
      profile: () => <Text>Min egen profil</Text>,
      'users/index': UserSearchRoute,
      'users/[id]': UserProfileRoute,
      'users/requests': FollowRequestsRoute,
    },
    { initialUrl },
  );
  await settle();
}

const settle = () => act(async () => void (await jest.advanceTimersByTimeAsync(400)));

async function type(text: string) {
  await fireEvent.changeText(screen.getByTestId('user-search-input'), text);
  await settle();
}

describe('#6 find users and see a profile', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetNavigationGuard();
    mockOffline = false;
    mockHasNetwork = true;
    mockHeld = null;
    mockRequests = [];
  });
  afterEach(() => jest.useRealTimers());

  test('Given the user «ola» exists, when I search «ol» from Hjem, then ola is shown and I can open the profile', async () => {
    await open('/');
    await fireEvent.press(screen.getByTestId('home-find-people'));
    await settle();
    await type('ol');
    expect(screen.getByText('Ola Nordmann')).toBeTruthy();
    expect(screen.getByText('@olga')).toBeTruthy();

    await fireEvent.press(screen.getByTestId(`user-${OLA.id}`));
    await settle();
    expect(screen.getByText('Profil')).toBeTruthy();
    expect(screen.queryByTestId('user-profile-private')).toBeNull();
  });

  test('Given my own username, when I search for it, then I am marked «Deg» and a press opens my own profile (#267)', async () => {
    await open('/users');
    await type('ola');
    expect(screen.getAllByText('Deg')).toHaveLength(1);
    expect(screen.getByTestId(`user-${ME.id}`)).toHaveTextContent(/Olav Meg.*Deg/);

    await fireEvent.press(screen.getByTestId(`user-${ME.id}`));
    await settle();
    expect(screen.getByText('Min egen profil')).toBeTruthy();
  });

  test('Given a private profile, when I open it, then it says that workouts are not shown', async () => {
    await open(`/users/${OLGA.id}`);
    expect(screen.getByText('@olga')).toBeTruthy();
    expect(screen.getByText('Profilen er privat. Øktene vises først når du er godtatt som følger.')).toBeTruthy();
  });

  test('Given no network, when I search, then a normal error is shown and «Prøv igjen» searches again', async () => {
    mockHasNetwork = false;
    await open('/users');
    await type('ol');
    expect(screen.getByText('Får ikke kontakt')).toBeTruthy();
    expect(screen.getByText(/SP-SOCIAL-001/)).toBeTruthy();

    mockHasNetwork = true;
    await fireEvent.press(screen.getByTestId('social-retry'));
    await settle();
    expect(screen.getByText('Ola Nordmann')).toBeTruthy();
  });

  test('Given no network, when I open a profile, then «Prøv igjen» loads it', async () => {
    mockHasNetwork = false;
    await open(`/users/${OLA.id}`);
    expect(screen.getByText('Får ikke kontakt')).toBeTruthy();
    mockHasNetwork = true;
    await fireEvent.press(screen.getByTestId('social-retry'));
    await settle();
    expect(screen.getByText('Ola Nordmann')).toBeTruthy();
  });

  test('Given nobody matches, then the search says so', async () => {
    await open('/users');
    await type('kari');
    expect(screen.getByText('Fant ingen med brukernavn som starter på «kari».')).toBeTruthy();
  });

  test('Given an earlier search answers last, then it does not replace the newest result', async () => {
    await open('/users');
    mockHeld = new Map();
    await type('ol');
    await type('olg');
    mockHeld.get('olg%')!();
    await settle();
    mockHeld.get('ol%')!();
    await settle();
    expect(screen.getByText('@olga')).toBeTruthy();
    expect(screen.queryByText('Ola Nordmann')).toBeNull();
  });

  test('Given a follow request, when I open Finn folk, then the number shows and the requests open from there (#8)', async () => {
    mockRequests = [{ follower: OLA }];
    await open('/users');
    expect(screen.getByText('1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('open-follow-requests'));
    await settle();
    expect(screen.getByTestId(`follow-request-${OLA.id}`)).toBeTruthy();
    expect(screen.getByText('Ola Nordmann')).toBeTruthy();
  });

  test('Given an offline-mode build, then Hjem has no search', async () => {
    mockOffline = true;
    await open('/');
    expect(screen.queryByTestId('home-find-people')).toBeNull();
  });
});
