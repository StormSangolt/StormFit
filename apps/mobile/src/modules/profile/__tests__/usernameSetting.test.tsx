import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { PreferencesProvider } from '@/lib/preferences';
import type { Result } from '@/lib/result';

import { UsernameSetting } from '../UsernameSetting';

const USER = '00000000-0000-4000-8000-000000000001';

const mockLoad = jest.fn<Promise<Result<string | null>>, unknown[]>();
const mockChoose = jest.fn<Promise<Result<string | null>>, unknown[]>();
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/modules/auth', () => ({
  AUTH_ERRORS: jest.requireActual('@/modules/auth/errors').AUTH_ERRORS,
  USERNAME_MAX_LENGTH: 20,
  loadUsername: (...args: unknown[]) => mockLoad(...args),
  chooseUsername: (...args: unknown[]) => mockChoose(...args),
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

const show = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider>
        <UsernameSetting userId={USER} />
      </PreferencesProvider>
    </I18nextProvider>,
  );

describe('#255 username in Settings', () => {
  beforeEach(() => jest.resetAllMocks());

  test('Given a user with a username, when opening Settings, then it is shown and cannot be changed', async () => {
    mockLoad.mockResolvedValue({ ok: true, value: 'storm' });
    await show();
    expect(await screen.findByText('Brukernavn: @storm')).toBeTruthy();
    expect(screen.queryByLabelText('Brukernavn')).toBeNull();
  });

  test('Given a user without one, when the name is taken and then a free one is saved, then both answers are shown', async () => {
    mockLoad.mockResolvedValue({ ok: true, value: null });
    mockChoose.mockResolvedValueOnce({ ok: false, code: 'SP-AUTH-006' }).mockResolvedValueOnce({ ok: true, value: 'ledig' });
    await show();
    await fireEvent.changeText(await screen.findByLabelText('Brukernavn'), 'tatt');
    await fireEvent.press(screen.getByRole('button', { name: 'Lagre brukernavn' }));
    expect(await screen.findByText('Brukernavnet er tatt. Velg et annet.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Brukernavn'), 'ledig');
    await fireEvent.press(screen.getByRole('button', { name: 'Lagre brukernavn' }));
    expect(await screen.findByText('Brukernavn: @ledig')).toBeTruthy();
  });

  test('Given no network, when opening Settings, then it says so and can be tried again', async () => {
    mockLoad.mockResolvedValueOnce({ ok: false, code: 'SP-AUTH-008' }).mockResolvedValueOnce({ ok: true, value: 'storm' });
    await show();
    await fireEvent.press(await screen.findByRole('button', { name: 'Prøv igjen' }));
    expect(await screen.findByText('Brukernavn: @storm')).toBeTruthy();
  });
});
