import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { File, Paths } from 'expo-file-system';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { bodyMeasurements, outbox, workouts } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, PreferencesProvider } from '@/lib/preferences';
import { fail, ok } from '@/lib/result';
import { ConfirmDialogHost } from '@/lib/ui';
import { AUTH_ERRORS } from '@/modules/auth';
import { logBodyWeight, SettingsScreen } from '@/modules/profile';
import type { RepositoryDeps } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-0000000000aa';
const T0 = new Date('2026-12-10T17:00:00.000Z');

const mockDeleteAccount = jest.fn();
const mockSignOut = jest.fn();
const forgetWorkouts = jest.fn();
const picture = { remove: jest.fn(), forget: jest.fn() };
jest.mock('@/modules/auth', () => ({
  AUTH_ERRORS: jest.requireActual('@/modules/auth/errors').AUTH_ERRORS,
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-0000000000aa', email: 'test@example.com' } }, offline: false }),
  deleteAccount: () => mockDeleteAccount(),
  signOut: () => mockSignOut(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('../UsernameSetting', () => ({ UsernameSetting: () => null }));
jest.mock('@/i18n', () => ({ LANGUAGE_CHOICES: ['system', 'nb', 'en'], setLanguage: jest.fn(), storedLanguageChoice: () => 'system' }));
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

describe('#28 «Slett konto» in Settings', () => {
  let db: AppDb;
  const localRows = () => db.select().from(bodyMeasurements).all().length + db.select().from(outbox).all().length;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockSignOut.mockResolvedValue(undefined);
    picture.remove.mockResolvedValue(ok());
    db = await createTestDb();
    let n = 0;
    const deps: RepositoryDeps = { db, now: () => T0, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    expect(logBodyWeight(deps, USER, { date: T0, weightKg: 80 }).ok).toBe(true);
    expect(localRows()).toBe(2);
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore({ getItemSync: () => null, setItemSync: () => undefined })}>
          <SettingsScreen deps={deps} forgetWorkouts={forgetWorkouts} picture={picture} />
          <ConfirmDialogHost />
        </PreferencesProvider>
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getByTestId('settings-delete-account'));
    expect(await screen.findByText('Slette kontoen?')).toBeTruthy();
  });

  test('Given the confirmation, when I cancel, then nothing is deleted', async () => {
    await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));
    await waitFor(() => expect(screen.queryByTestId('confirm-dialog')).toBeNull());
    expect(mockDeleteAccount).not.toHaveBeenCalled();
    expect(localRows()).toBe(2);
  });

  test('Given I confirm and the server deletes the account, then local data and export files are gone and I am signed out', async () => {
    const exported = new File(Paths.cache, 'stormfit-data.json');
    exported.create({ overwrite: true });
    db.insert(workouts).values({ id: 'w1', userId: USER, startedAt: T0, updatedAt: T0 }).run();
    mockDeleteAccount.mockResolvedValue(ok());
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    expect(localRows()).toBe(0);
    expect(forgetWorkouts).toHaveBeenCalledWith(['w1']);
    expect(picture.remove.mock.invocationCallOrder[0]!).toBeLessThan(mockDeleteAccount.mock.invocationCallOrder[0]!);
    expect(picture.forget).toHaveBeenCalledTimes(1);
    expect(new File(Paths.cache, 'stormfit-data.json').exists).toBe(false);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  test('Given the profile picture cannot be removed (#2), when I confirm, then the account is not deleted', async () => {
    picture.remove.mockResolvedValue(fail(AUTH_ERRORS.deleteAccountOffline));
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(await screen.findByText('Fikk ikke kontakt')).toBeTruthy();
    expect(mockDeleteAccount).not.toHaveBeenCalled();
    expect(localRows()).toBe(2);
  });

  test.each([
    ['no network', AUTH_ERRORS.deleteAccountOffline, 'Fikk ikke kontakt'],
    ['a server error', AUTH_ERRORS.deleteAccountFailed, 'Kunne ikke slette kontoen'],
  ])('Given %s, when I confirm, then I see an error, keep my local data and stay signed in', async (_name, error, title) => {
    mockDeleteAccount.mockResolvedValue(fail(error));
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(await screen.findByText(title)).toBeTruthy();
    expect(localRows()).toBe(2);
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.getByText('Slett konto')).toBeTruthy();
  });
});
