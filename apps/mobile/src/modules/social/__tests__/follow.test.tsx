import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { ok, type Result } from '@/lib/result';
import { type FollowState, type ProfileStats, type ProfileWithFollow, SOCIAL_ERRORS, UserProfileScreen, type WorkoutPage } from '@/modules/social';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const OLA = { id: '00000000-0000-4000-8000-000000000002', username: 'ola', displayName: 'Ola Nordmann', isPrivate: false };

// The workouts and numbers have their own tests (#271); here they never answer.
const loadWorkouts = () => new Promise<Result<WorkoutPage>>(() => undefined);
const loadStats = () => new Promise<Result<ProfileStats>>(() => undefined);

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

async function open(value: ProfileWithFollow) {
  const onFollow = jest.fn<Promise<Result<FollowState>>, []>(async () => ok('accepted'));
  const onUnfollow = jest.fn<Promise<Result<FollowState>>, []>(async () => ok('none'));
  const load = async () => ok(value);
  await render(
    <I18nextProvider i18n={i18n}>
      <UserProfileScreen
        load={load}
        loadWorkouts={loadWorkouts}
        loadStats={loadStats}
        onFollow={onFollow}
        onUnfollow={onUnfollow}
        onOpenWorkout={() => undefined}
        onBack={() => undefined}
      />
    </I18nextProvider>,
  );
  await act(async () => undefined);
  return { onFollow, onUnfollow };
}

const press = (label: string) => act(async () => void fireEvent.press(screen.getByText(label)));

describe('#7 follow an open profile', () => {
  test('Given ola has an open profile, when I press Følg, then I follow at once and can stop following', async () => {
    const { onFollow, onUnfollow } = await open({ profile: OLA, follow: 'none' });
    await press('Følg');
    expect(onFollow).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Følg')).toBeNull();

    await press('Slutt å følge');
    expect(onUnfollow).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Følg')).toBeTruthy();
  });

  test('Given the server has not answered, then the button still says Følg and cannot be pressed again', async () => {
    const { onFollow } = await open({ profile: OLA, follow: 'none' });
    let answer!: (result: Result<FollowState>) => void;
    onFollow.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await press('Følg');
    await press('Følg');
    expect(onFollow).toHaveBeenCalledTimes(1);
    await act(async () => answer(ok('accepted')));
    expect(screen.getByText('Slutt å følge')).toBeTruthy();
  });

  test('Given no network, when I press Følg, then the button is unchanged with a calm error, and a new press works', async () => {
    const { onFollow } = await open({ profile: OLA, follow: 'none' });
    onFollow.mockResolvedValueOnce({ ok: false, code: SOCIAL_ERRORS.network.code });
    await press('Følg');
    expect(screen.getByText(/Får ikke kontakt.*SP-SOCIAL-001/)).toBeTruthy();

    await press('Følg');
    expect(screen.queryByTestId('user-follow-error')).toBeNull();
    expect(screen.getByText('Slutt å følge')).toBeTruthy();
  });

  test('Given my own profile, then there is no button', async () => {
    await open({ profile: OLA, follow: null });
    expect(screen.queryByTestId('user-follow')).toBeNull();
  });

});

describe('#8 ask to follow a private profile', () => {
  const PRIVATE = { ...OLA, isPrivate: true };

  test('Given ola has a private profile, when I press Følg, then a request is sent and I can withdraw it', async () => {
    const { onFollow, onUnfollow } = await open({ profile: PRIVATE, follow: 'none' });
    expect(screen.getByText('Profilen er privat. Øktene vises først når du er godtatt som følger.')).toBeTruthy();
    onFollow.mockResolvedValueOnce(ok('pending'));
    await press('Følg');
    expect(screen.getByText('Forespørselen er sendt. Øktene vises først når den er godtatt.')).toBeTruthy();

    await press('Trekk tilbake forespørselen');
    expect(onUnfollow).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Følg')).toBeTruthy();
  });

  test('Given ola accepted the request, when I open the profile, then it says I am a follower', async () => {
    await open({ profile: PRIVATE, follow: 'accepted' });
    expect(screen.getByText('Profilen er privat. Du er godtatt som følger.')).toBeTruthy();
    expect(screen.getByText('Slutt å følge')).toBeTruthy();
  });
});
