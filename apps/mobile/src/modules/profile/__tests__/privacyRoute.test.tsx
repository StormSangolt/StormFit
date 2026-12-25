import { act, fireEvent, screen } from '@testing-library/react-native';
import { router, Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';

import RootLayout from '@/app/_layout';
import AuthLayout from '@/app/(auth)/_layout';
import PrivacyRoute from '@/app/privacy';
import i18n from '@/i18n';
import { resetNavigationGuard } from '@/lib/navigation';
import { SignInScreen } from '@/modules/auth';

let mockSession: { user: { id: string } } | null = null;
// expo-router's own test mocks would replace the Reanimated stand-in from jestSetup.ts.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: { getItemSync: () => null, setItemSync: jest.fn(), removeItemSync: jest.fn() },
}));
jest.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }));
jest.mock('@/lib/repositoryDeps', () => ({ repositoryDeps: {} }));
jest.mock('@/lib/crashReporting', () => ({ initCrashReporting: jest.fn(), wrapApp: (root: unknown) => root }));
jest.mock('@/wiring/appRestTimer', () => ({ appRestTimer: { setUser: jest.fn() } }));
jest.mock('@/db', () => ({ db: {}, useLocalDbMigrations: () => ({ success: true }) }));
jest.mock('@/modules/exercises', () => ({
  ...jest.requireActual('@/modules/exercises'),
  useExerciseLibrarySeed: () => ({ ready: true }),
}));
jest.mock('@/modules/auth', () => ({
  ...jest.requireActual('@/modules/auth'),
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({ session: mockSession, isLoading: false, errorCode: null, retry: jest.fn(), offline: false }),
}));

const routes = {
  _layout: RootLayout,
  '(auth)/_layout': AuthLayout,
  '(auth)/sign-in': SignInScreen,
  '(tabs)/_layout': () => <Slot />,
  '(tabs)/index': () => <Text>Home</Text>,
  settings: () => <Text>Settings</Text>,
  privacy: PrivacyRoute,
};

describe('Privacy statement (#36)', () => {
  beforeEach(async () => {
    // Only the routes this test needs exist; the root layout names all of them.
    jest.spyOn(console, 'warn').mockImplementation((message: unknown) => {
      if (!String(message).startsWith('[Layout children]')) throw new Error(String(message));
    });
    resetNavigationGuard();
    await i18n.changeLanguage('nb');
  });

  afterEach(() => jest.restoreAllMocks());

  test('Given I am signed out, when the app starts and I press Personvernerklæring, then the statement opens and Tilbake returns to sign-in', async () => {
    mockSession = null;
    await renderRouter(routes, { initialUrl: '/' });
    expect(screen.getByTestId('sign-in-privacy')).toBeTruthy();
    expect(screen.queryByText('Hva vi lagrer')).toBeNull();

    await fireEvent.press(screen.getByTestId('sign-in-privacy'));
    expect(await screen.findByText('Hva vi lagrer')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('privacy-back'));
    expect(screen.queryByText('Hva vi lagrer')).toBeNull();
    expect(screen.getByTestId('sign-in-privacy')).toBeTruthy();
  });

  test('Given I am signed in, when the app starts, then it opens on the tabs and the statement can still be opened', async () => {
    mockSession = { user: { id: '00000000-0000-4000-8000-000000000001' } };
    await renderRouter(routes, { initialUrl: '/' });
    expect(screen.getByText('Home')).toBeTruthy();
    await act(async () => router.push('/privacy'));
    expect(await screen.findByText('Hva vi lagrer')).toBeTruthy();
  });

  test.each([
    ['nb', 'Dette sendes:', 'Dette sendes ikke: e-post', '«Eksporter til JSON (alt)»'],
    ['en', 'This is sent:', 'This is not sent: email', '“Export to JSON (everything)”'],
  ])('Given the app is in %s, when I read the statement, then it says what crash reports send and do not send, and how to export', async (lng, sent, notSent, exportButton) => {
    mockSession = null;
    await i18n.changeLanguage(lng);
    await renderRouter(routes, { initialUrl: '/privacy' });
    expect(screen.getByText(new RegExp(`${sent}[^]*${notSent}`))).toBeTruthy();
    expect(screen.getByText(new RegExp(exportButton.replace(/[()]/g, '\\$&')))).toBeTruthy();
  });

  test.each([
    ['nb', ['Følgerne dine ser', '«Bare meg»', 'godkjenne dem først', 'søke opp brukernavnet', 'Hevy-nøkkel', '«Slett konto»']],
    ['en', ['Your followers see', '“Only me”', 'approve them first', 'search for your username', 'Hevy key', '“Delete account”']],
  ])('Given the app is in %s, when I read the statement, then it covers followers, private profiles, usernames, Hevy and deleting the account (#348)', async (lng, phrases) => {
    mockSession = null;
    await i18n.changeLanguage(lng);
    await renderRouter(routes, { initialUrl: '/privacy' });
    for (const phrase of phrases) expect(screen.getAllByText(new RegExp(phrase)).length).toBeGreaterThan(0);
  });

  test.each([
    ['nb', ['Skriv til stormfit\\.app@gmail\\.com', 'samtykket ditt', 'til du sletter dem']],
    ['en', ['Write to stormfit\\.app@gmail\\.com', 'your consent', 'until you delete it']],
  ])('Given the app is in %s, when I read the statement, then it says who to write to, why data is stored and for how long (#266)', async (lng, phrases) => {
    mockSession = null;
    await i18n.changeLanguage(lng);
    await renderRouter(routes, { initialUrl: '/privacy' });
    for (const phrase of phrases) expect(screen.getAllByText(new RegExp(phrase)).length).toBeGreaterThan(0);
  });
});
