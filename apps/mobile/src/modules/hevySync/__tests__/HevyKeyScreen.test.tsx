import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { fail, ok } from '@/lib/result';
import { ConfirmDialogHost } from '@/lib/ui';
import { HEVY_SYNC_ERRORS, HevyKeyScreen, type HevyStatus } from '@/modules/hevySync';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const FAKE_KEY = 'FAKE-HEVY-KEY-FOR-TESTS-0001';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const createApi = (saved: boolean, sending: HevyStatus = { sent: 0, problems: [] }) => ({
  loadStatus: jest.fn(async () => ok(sending)),
  retrySending: jest.fn(async () => ok()),
  hasKey: jest.fn(async () => ok(saved)),
  saveKey: jest.fn(async (_key: string) => ok()),
  removeKey: jest.fn(async () => ok()),
});

const open = (api: Parameters<typeof HevyKeyScreen>[0]['api']) =>
  render(
    <I18nextProvider i18n={i18n}>
      <HevyKeyScreen api={api} onClose={jest.fn()} />
      <ConfirmDialogHost />
    </I18nextProvider>,
  );

describe('#18 Hevy key screen', () => {
  test('Given no key, when I save one, then the field is emptied and the key is nowhere on the screen', async () => {
    const api = createApi(false);
    await open(api);
    await screen.findByText('Ingen nøkkel lagret');
    expect(screen.getByTestId('hevy-key-input').props.secureTextEntry).toBe(true);

    await fireEvent.changeText(screen.getByTestId('hevy-key-input'), FAKE_KEY);
    await fireEvent.press(screen.getByTestId('hevy-key-save'));

    await screen.findByText('Nøkkel lagret');
    expect(api.saveKey).toHaveBeenCalledWith(FAKE_KEY);
    expect(JSON.stringify(screen.toJSON())).not.toContain(FAKE_KEY);
  });

  test('Given a saved key, when I save another, then it is replaced', async () => {
    const api = createApi(true);
    await open(api);
    await screen.findByText('Bytt nøkkel');
    await fireEvent.changeText(screen.getByTestId('hevy-key-input'), FAKE_KEY);
    await fireEvent.press(screen.getByTestId('hevy-key-save'));
    await screen.findByText('Nøkkelen er lagret.');
    expect(api.saveKey).toHaveBeenCalledTimes(1);
  });

  test('Given a saved key, when I remove it, then I am asked first', async () => {
    const api = createApi(true);
    await open(api);
    await fireEvent.press(await screen.findByTestId('hevy-key-remove'));
    expect(api.removeKey).not.toHaveBeenCalled();

    await fireEvent.press(await screen.findByTestId('confirm-dialog-confirm'));
    await screen.findByText('Ingen nøkkel lagret');
    expect(api.removeKey).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('hevy-key-remove')).toBeNull();
  });

  test('Given a key the server refuses, when I save, then what I typed is kept and the reason is shown', async () => {
    const api = { ...createApi(false), saveKey: jest.fn(async () => fail(HEVY_SYNC_ERRORS.invalidKey)) };
    await open(api);
    await screen.findByText('Ingen nøkkel lagret');
    await fireEvent.changeText(screen.getByTestId('hevy-key-input'), 'short');
    await fireEvent.press(screen.getByTestId('hevy-key-save'));
    await screen.findByText(/ser ikke ut som en Hevy-nøkkel/);
    expect(screen.getByTestId('hevy-key-input').props.value).toBe('short');
  });

  test('Given the answer to a save is lost, then the screen no longer claims that there is no key', async () => {
    const api = { ...createApi(false), saveKey: jest.fn(async () => fail(HEVY_SYNC_ERRORS.offline)) };
    await open(api);
    await screen.findByText('Ingen nøkkel lagret');
    await fireEvent.changeText(screen.getByTestId('hevy-key-input'), FAKE_KEY);
    await fireEvent.press(screen.getByTestId('hevy-key-save'));
    await screen.findByText('Vet ikke om en nøkkel er lagret');
    expect(screen.queryByText('Ingen nøkkel lagret')).toBeNull();
  });

  test('Given no network, when the screen opens, then it does not claim that there is no key, and I can try again', async () => {
    const api = createApi(true);
    api.hasKey.mockResolvedValueOnce(fail(HEVY_SYNC_ERRORS.offline) as never);
    await open(api);
    await screen.findByText('Vet ikke om en nøkkel er lagret');
    await screen.findByText(/Fikk ikke kontakt med serveren/);

    await fireEvent.press(screen.getByTestId('hevy-key-retry'));
    await waitFor(() => expect(screen.getByText('Nøkkel lagret')).toBeTruthy());
  });

  test('#22 Given workouts Hevy did not get, when I open the screen, then I see how many and why, and can send them again', async () => {
    const api = createApi(true, {
      sent: 3,
      problems: [
        { workoutId: 'a', state: 'failed', error: 'workout_rejected' },
        { workoutId: 'b', state: 'waiting', error: 'unavailable' },
      ],
    });
    await open(api);
    await screen.findByText('3 økter er sendt til Hevy');
    expect(screen.getByText('2 økter er ikke i Hevy')).toBeTruthy();
    expect(screen.getByText('Hevy godtok ikke økten.')).toBeTruthy();
    expect(screen.getByText(/Hevy svarte ikke/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('hevy-send-again'));
    await screen.findByText(/sendes på nytt/);
    expect(api.retrySending).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('2 økter er ikke i Hevy')).toBeNull();
  });

  test('#22 Given no key, when I open the screen, then nothing is asked or said about sending', async () => {
    const api = createApi(false);
    await open(api);
    await screen.findByText('Ingen nøkkel lagret');
    expect(api.loadStatus).not.toHaveBeenCalled();
    expect(screen.queryByTestId('hevy-sending')).toBeNull();
  });
});
