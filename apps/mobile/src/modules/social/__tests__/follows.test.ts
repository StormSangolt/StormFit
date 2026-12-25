import type { SupabaseClient } from '@supabase/supabase-js';

import { followUser, loadProfileWithFollow, SOCIAL_ERRORS, unfollowUser } from '@/modules/social';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const ME = '00000000-0000-4000-8000-000000000001';
const OLA = '00000000-0000-4000-8000-000000000002';
const OLA_ROW = { id: OLA, username: 'ola', display_name: 'Ola Nordmann', is_private: false };

type Answer = { data: unknown; error: { code?: string } | null; status: number };
const answered = (data: unknown): Answer => ({ data, error: null, status: 200 });
const NO_NETWORK: Answer = { data: null, error: {}, status: 0 };
const REFUSED: Answer = { data: null, error: { code: '42501' }, status: 403 };

/** Answers the requests to each table in order and records the calls that built them. */
function stubClient(answers: { follows?: Answer[]; profiles?: Answer[] }) {
  const calls: unknown[][] = [];
  const from = (table: 'follows' | 'profiles') => {
    const chain: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(answers[table]!.shift()).then(resolve),
    };
    for (const method of ['select', 'eq', 'maybeSingle', 'upsert', 'delete']) {
      chain[method] = (...args: unknown[]) => (calls.push([method, ...args]), chain);
    }
    return chain;
  };
  return { client: { schema: () => ({ from }) } as unknown as SupabaseClient, calls };
}

describe('#7 followUser', () => {
  test('Given an open profile, when I follow, then the status is the server’s and the app never sends one', async () => {
    const { client, calls } = stubClient({ follows: [answered([{ status: 'accepted' }])] });
    expect(await followUser(client, ME, OLA)).toEqual({ ok: true, value: 'accepted' });
    expect(calls).toContainEqual([
      'upsert',
      { follower_id: ME, followee_id: OLA },
      { onConflict: 'follower_id,followee_id', ignoreDuplicates: true },
    ]);
  });

  test('Given the profile became private, when I follow, then the answer is pending', async () => {
    const { client } = stubClient({ follows: [answered([{ status: 'pending' }])] });
    expect(await followUser(client, ME, OLA)).toEqual({ ok: true, value: 'pending' });
  });

  test('Given I already follow, when I follow again, then the existing status is read instead of an error', async () => {
    const { client } = stubClient({ follows: [answered([]), answered({ status: 'accepted' })] });
    expect(await followUser(client, ME, OLA)).toEqual({ ok: true, value: 'accepted' });
  });

  test.each([
    ['no network', NO_NETWORK, SOCIAL_ERRORS.network.code],
    ['the server refuses', REFUSED, SOCIAL_ERRORS.followFailed.code],
  ])('Given %s, then following and unfollowing fail with the code', async (_, answer, code) => {
    const { client } = stubClient({ follows: [answer, answer] });
    expect(await followUser(client, ME, OLA)).toEqual({ ok: false, code });
    expect(await unfollowUser(client, ME, OLA)).toEqual({ ok: false, code });
  });
});

describe('#7 unfollowUser', () => {
  test('Given I follow ola, when I stop, then only my own follow of ola is deleted', async () => {
    const { client, calls } = stubClient({ follows: [{ data: null, error: null, status: 204 }] });
    expect(await unfollowUser(client, ME, OLA)).toEqual({ ok: true, value: 'none' });
    expect(calls).toEqual([['delete'], ['eq', 'follower_id', ME], ['eq', 'followee_id', OLA]]);
  });
});

describe('#7 loadProfileWithFollow', () => {
  test('Given my own profile, then there is nothing to follow and the server is not asked', async () => {
    const { client } = stubClient({ profiles: [answered({ ...OLA_ROW, id: ME })], follows: [] });
    expect(await loadProfileWithFollow(client, ME, ME)).toMatchObject({ ok: true, value: { follow: null } });
  });

  test('Given the follow cannot be read, then the profile fails instead of showing a wrong button', async () => {
    const { client } = stubClient({ profiles: [answered(OLA_ROW)], follows: [NO_NETWORK] });
    expect(await loadProfileWithFollow(client, ME, OLA)).toEqual({ ok: false, code: SOCIAL_ERRORS.network.code });
  });
});
