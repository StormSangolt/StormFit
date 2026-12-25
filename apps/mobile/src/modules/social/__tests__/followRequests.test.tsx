import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import type { ReactElement } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { fail, ok, type Result } from '@/lib/result';
import { FollowRequestsScreen, type FollowState, PrivateProfileSetting, SOCIAL_ERRORS, type UserProfile } from '@/modules/social';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const KARI = { id: '00000000-0000-4000-8000-000000000003', username: 'kari', displayName: 'Kari Nordmann', isPrivate: false };
const PER = { id: '00000000-0000-4000-8000-000000000004', username: 'per', displayName: null, isPrivate: true };

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

async function show(element: ReactElement) {
  await render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
  await act(async () => undefined);
}
const press = (testID: string) => act(async () => void fireEvent.press(screen.getByTestId(testID)));

describe('#8 follow requests', () => {
  async function open(first: Result<UserProfile[]>) {
    const load = jest.fn(async (): Promise<Result<UserProfile[]>> => ok([KARI, PER])).mockResolvedValueOnce(first);
    const onAccept = jest.fn<Promise<Result<FollowState>>, [string]>(async () => ok('accepted'));
    const onDecline = jest.fn<Promise<Result<FollowState>>, [string]>(async () => ok('none'));
    await show(
      <FollowRequestsScreen load={load} onAccept={onAccept} onDecline={onDecline} onOpen={() => undefined} onBack={() => undefined} />,
    );
    return { onAccept, onDecline };
  }

  test('Given two requests, when I accept one and decline the other, then each row says so and stays', async () => {
    const { onAccept, onDecline } = await open(ok([KARI, PER]));
    await press(`follow-accept-${KARI.id}`);
    expect(onAccept).toHaveBeenCalledWith(KARI.id);
    expect(screen.getByText('Godtatt')).toBeTruthy();
    expect(screen.getByText('Kari Nordmann')).toBeTruthy();
    expect(screen.queryByTestId(`follow-accept-${KARI.id}`)).toBeNull();

    await press(`follow-decline-${PER.id}`);
    expect(onDecline).toHaveBeenCalledWith(PER.id);
    expect(screen.getByText('Avslått')).toBeTruthy();
  });

  test('Given the request was withdrawn, when I accept, then it says so', async () => {
    const { onAccept } = await open(ok([KARI]));
    onAccept.mockResolvedValueOnce(ok('none'));
    await press(`follow-accept-${KARI.id}`);
    expect(screen.getByText('Forespørselen er trukket tilbake')).toBeTruthy();
  });

  test('Given it was accepted on another phone, when I decline, then it says accepted', async () => {
    const { onDecline } = await open(ok([KARI]));
    onDecline.mockResolvedValueOnce(ok('accepted'));
    await press(`follow-decline-${KARI.id}`);
    expect(screen.getByText('Godtatt')).toBeTruthy();
  });

  test('Given no network, when I accept, then the buttons stay with a calm error, and a new press works', async () => {
    const { onAccept } = await open(ok([KARI]));
    onAccept.mockResolvedValueOnce(fail(SOCIAL_ERRORS.network));
    await press(`follow-accept-${KARI.id}`);
    expect(screen.getByText(/Får ikke kontakt.*SP-SOCIAL-001/)).toBeTruthy();
    await press(`follow-accept-${KARI.id}`);
    expect(screen.queryByTestId('follow-requests-error')).toBeNull();
    expect(screen.getByText('Godtatt')).toBeTruthy();
  });

  test('Given no requests, then the screen says so', async () => {
    await open(ok([]));
    expect(screen.getByText('Ingen forespørsler nå')).toBeTruthy();
  });

  test('Given the list cannot be read, then «Prøv igjen» loads it', async () => {
    await open(fail(SOCIAL_ERRORS.network));
    await press('social-retry');
    expect(screen.getByText('Kari Nordmann')).toBeTruthy();
  });
});

describe('#8 private profile in Settings', () => {
  const theSwitch = () => screen.getByTestId('settings-private-profile');

  test('Given an open profile, when I turn on «Privat profil», then the switch shows the server’s answer', async () => {
    const onChange = jest.fn(async (next: boolean) => ok(next));
    const load = async () => ok(false);
    await show(<PrivateProfileSetting load={load} onChange={onChange} />);
    expect(theSwitch().props.value).toBe(false);
    await act(async () => void fireEvent(theSwitch(), 'valueChange', true));
    expect(onChange).toHaveBeenCalledWith(true);
    expect(theSwitch().props.value).toBe(true);
  });

  test('Given no network, when I turn it on, then it stays off with the reason and code', async () => {
    const load = async () => ok(false);
    await show(<PrivateProfileSetting load={load} onChange={async () => fail(SOCIAL_ERRORS.network)} />);
    await act(async () => void fireEvent(theSwitch(), 'valueChange', true));
    expect(theSwitch().props.value).toBe(false);
    expect(screen.getByText('Får ikke kontakt (SP-SOCIAL-001)')).toBeTruthy();
  });

  test('Given the change was stored but its answer was lost, when I turn it off, then the switch shows what is stored', async () => {
    const load = jest.fn(async () => ok(false)).mockResolvedValueOnce(ok(true));
    await show(<PrivateProfileSetting load={load} onChange={async () => fail(SOCIAL_ERRORS.network)} />);
    expect(theSwitch().props.value).toBe(true);
    await act(async () => void fireEvent(theSwitch(), 'valueChange', false));
    expect(theSwitch().props.value).toBe(false);
    expect(screen.queryByText(/SP-SOCIAL-001/)).toBeNull();
  });

  test('Given neither the change nor a new reading gets an answer, when I turn it off, then no switch claims it is private', async () => {
    const load = jest.fn(async (): Promise<Result<boolean>> => fail(SOCIAL_ERRORS.network)).mockResolvedValueOnce(ok(true));
    await show(<PrivateProfileSetting load={load} onChange={async () => fail(SOCIAL_ERRORS.network)} />);
    await act(async () => void fireEvent(theSwitch(), 'valueChange', false));
    expect(screen.queryByTestId('settings-private-profile')).toBeNull();
    expect(screen.getByText('Får ikke kontakt (SP-SOCIAL-001)')).toBeTruthy();
    load.mockResolvedValueOnce(ok(false));
    await press('settings-private-profile-retry');
    expect(theSwitch().props.value).toBe(false);
  });

  test('Given it cannot be read, then there is no switch to misread, and «Prøv igjen» loads it', async () => {
    const load = jest.fn(async (): Promise<Result<boolean>> => ok(true)).mockResolvedValueOnce(fail(SOCIAL_ERRORS.network));
    await show(<PrivateProfileSetting load={load} onChange={async (next) => ok(next)} />);
    expect(screen.queryByTestId('settings-private-profile')).toBeNull();
    await press('settings-private-profile-retry');
    expect(theSwitch().props.value).toBe(true);
  });
});
