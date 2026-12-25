import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { PreferencesProvider } from '@/lib/preferences';
import type { Result } from '@/lib/result';

import { UsernamePrompt } from '../UsernamePrompt';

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
        <UsernamePrompt userId={USER} />
      </PreferencesProvider>
    </I18nextProvider>,
  );

describe('#358 Home asks for a username', () => {
  beforeEach(() => jest.resetAllMocks());

  test('Given a user without a username, when Home opens, then they can choose one and the question goes away', async () => {
    mockLoad.mockResolvedValue({ ok: true, value: null });
    mockChoose.mockResolvedValueOnce({ ok: false, code: 'SP-AUTH-006' }).mockResolvedValueOnce({ ok: true, value: 'ledig' });
    await show();
    await fireEvent.changeText(await screen.findByLabelText('Brukernavn'), 'tatt');
    await fireEvent.press(screen.getByRole('button', { name: 'Lagre brukernavn' }));
    expect(await screen.findByText('Brukernavnet er tatt. Velg et annet.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Brukernavn'), 'ledig');
    await fireEvent.press(screen.getByRole('button', { name: 'Lagre brukernavn' }));
    expect(screen.queryByTestId('username-prompt')).toBeNull();
  });

  test('Given the question, when I press «Senere», then it goes away without saving', async () => {
    mockLoad.mockResolvedValue({ ok: true, value: null });
    await show();
    await fireEvent.press(await screen.findByRole('button', { name: 'Senere' }));
    expect(screen.queryByTestId('username-prompt')).toBeNull();
    expect(mockChoose).not.toHaveBeenCalled();
  });

  test.each([
    ['has a username', { ok: true, value: 'storm' }],
    ['has no network', { ok: false, code: 'SP-AUTH-008' }],
  ] as [string, Result<string | null>][])('Given a user who %s, when Home opens, then nothing is asked', async (_, answer) => {
    mockLoad.mockResolvedValue(answer);
    await show();
    await act(async () => {});
    expect(mockLoad).toHaveBeenCalled();
    expect(screen.queryByTestId('username-prompt')).toBeNull();
  });
});
