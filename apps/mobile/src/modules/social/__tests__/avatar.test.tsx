import type { SupabaseClient } from '@supabase/supabase-js';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { setLogSink } from '@/lib/log';
import { fail, ok } from '@/lib/result';
import { ConfirmDialogHost } from '@/lib/ui';
import { OwnAvatar, removeAvatar, saveAvatar, SOCIAL_ERRORS } from '@/modules/social';

import { ProfileAvatar } from '../ProfileAvatar';

const USER = '00000000-0000-4000-8000-000000000001';
const NEW = '11111111-1111-4111-8111-111111111111';
const NEW_PATH = `${USER}/${NEW}.jpg`;
const OLD_PATH = `${USER}/22222222-2222-4222-8222-222222222222.jpg`;

const mockStored = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: (key: string) => mockStored.get(key) ?? null,
    setItemSync: (key: string, value: string) => void mockStored.set(key, value),
    removeItemSync: (key: string) => void mockStored.delete(key),
  },
}));
jest.mock('@/lib/supabase', () => ({
  supabase: { storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://server.test/${path}` } }) }) } },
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

/** A server with files and one profile; `failing` names the steps that get no answer. */
function server(files: string[], failing: string[] = []) {
  const state = { files: [...files], shown: files[0] ?? null };
  const step = (name: string, run: () => unknown) =>
    failing.includes(name)
      ? Promise.resolve({ data: null, error: { message: 'Network request failed' }, status: 0 })
      : Promise.resolve({ data: run() ?? null, error: null, status: 204 });
  const client = {
    storage: {
      from: () => ({
        upload: (path: string) => step('upload', () => void state.files.push(path)),
        list: (folder: string) => step('list', () => state.files.map((path) => ({ name: path.slice(folder.length + 1) }))),
        remove: (paths: string[]) => step('remove', () => void (state.files = state.files.filter((path) => !paths.includes(path)))),
      }),
    },
    schema: () => ({
      from: () => ({ update: (row: { avatar_url: string | null }) => ({ eq: () => step('profile', () => void (state.shown = row.avatar_url)) }) }),
    }),
  };
  return { client: client as unknown as SupabaseClient, state };
}

let restoreLog: () => void;
beforeEach(() => {
  mockStored.clear();
  restoreLog = setLogSink(() => {});
});
afterEach(() => restoreLog());

describe('#2 storing the profile picture', () => {
  const save = (client: SupabaseClient) => saveAvatar(client, USER, new ArrayBuffer(4), () => NEW);

  test('Given an old picture, when I choose a new one, then the profile shows the new and the old file is gone', async () => {
    const { client, state } = server([OLD_PATH]);
    expect(await save(client)).toEqual(ok(NEW_PATH));
    expect(state).toEqual({ files: [NEW_PATH], shown: NEW_PATH });
  });

  test.each(['upload', 'profile'])('Given no network at the step «%s», then the profile keeps the old picture, which still exists', async (step) => {
    const { client, state } = server([OLD_PATH], [step]);
    expect(await save(client)).toEqual(fail(SOCIAL_ERRORS.network));
    expect(state.shown).toBe(OLD_PATH);
    expect(state.files).toContain(OLD_PATH);
  });

  test('Given the old file cannot be removed, then the new picture stands, and the next change removes both', async () => {
    const { client, state } = server([OLD_PATH], ['remove']);
    expect(await save(client)).toEqual(ok(NEW_PATH));
    const next = server(state.files);
    await saveAvatar(next.client, USER, new ArrayBuffer(4), () => '33333333-3333-4333-8333-333333333333');
    expect(next.state.files).toHaveLength(1);
  });

  test('Given a picture, when I remove it, then it is gone from the profile and the server, and a file left is an error', async () => {
    const { client, state } = server([OLD_PATH]);
    expect(await removeAvatar(client, USER)).toEqual(ok(null));
    expect(state).toEqual({ files: [], shown: null });
    expect((await removeAvatar(server([OLD_PATH], ['remove']).client, USER)).ok).toBe(false);
  });
});

describe('#2 showing the profile picture', () => {
  const profile = { id: USER, username: 'ola', displayName: 'Ola', isPrivate: false };

  test('Given a user with a picture, then it shows, and without one the first letter shows', async () => {
    const view = await render(<ProfileAvatar profile={{ ...profile, avatarPath: NEW_PATH }} size={40} />);
    expect(screen.getByTestId('avatar-image', { includeHiddenElements: true })).toBeTruthy();
    await view.rerender(<ProfileAvatar profile={profile} size={40} />);
    expect(screen.queryByTestId('avatar-image', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('O', { includeHiddenElements: true })).toBeTruthy();
  });

  const hasPicture = () => screen.queryByTestId('avatar-image', { includeHiddenElements: true }) !== null;
  const tap = (testID: string) => act(async () => void fireEvent.press(screen.getByTestId(testID)));
  async function open(props: Partial<React.ComponentProps<typeof OwnAvatar>>) {
    const all = {
      userId: USER,
      initials: 'OL',
      load: jest.fn(async () => ok<string | null>(null)),
      pickAndSave: jest.fn(async () => ok<string | null>(NEW_PATH)),
      remove: jest.fn(async () => ok(null)),
      ...props,
    };
    await render(
      <I18nextProvider i18n={i18n}>
        <OwnAvatar {...all} />
        <ConfirmDialogHost />
      </I18nextProvider>,
    );
    await act(async () => undefined);
    return all;
  }

  test('Given no picture, when I tap and choose one, then it shows on my profile', async () => {
    await open({});
    expect(hasPicture()).toBe(false);
    await tap('profile-avatar');
    expect(hasPicture()).toBe(true);
  });

  test('Given I close the picker, then nothing changes', async () => {
    await open({ pickAndSave: async () => ok(null), load: async () => ok(OLD_PATH) });
    await tap('profile-avatar');
    await tap('confirm-dialog-alternative');
    expect(hasPicture()).toBe(true);
  });

  test('Given a picture, when I choose «Fjern bildet», then my initials show', async () => {
    const { remove, pickAndSave } = await open({ load: async () => ok(OLD_PATH) });
    await tap('profile-avatar');
    await tap('confirm-dialog-confirm');
    expect(remove).toHaveBeenCalledTimes(1);
    expect(pickAndSave).not.toHaveBeenCalled();
    expect(hasPicture()).toBe(false);
  });

  test('Given no network, then the last known picture shows, and changing it says why it failed', async () => {
    mockStored.set(`profile.avatar.${USER}`, OLD_PATH);
    await open({ load: async () => fail(SOCIAL_ERRORS.network), pickAndSave: async () => fail(SOCIAL_ERRORS.network) });
    expect(hasPicture()).toBe(true);
    await tap('profile-avatar');
    await tap('confirm-dialog-alternative');
    expect(await screen.findByText(/Får ikke kontakt.*SP-SOCIAL-001/)).toBeTruthy();
    expect(hasPicture()).toBe(true);
  });
});
