import type { SupabaseClient } from '@supabase/supabase-js';

import { acceptFollowRequest, declineFollowRequest, loadFollowRequests, setProfilePrivate, SOCIAL_ERRORS } from '@/modules/social';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const ME = '00000000-0000-4000-8000-000000000001';
const KARI = '00000000-0000-4000-8000-000000000003';
const KARI_ROW = { id: KARI, username: 'kari', display_name: null, is_private: false };

type Answer = { data: unknown; error: { code?: string } | null; status: number };
const answered = (data: unknown): Answer => ({ data, error: null, status: 200 });
const NO_NETWORK: Answer = { data: null, error: {}, status: 0 };
const REFUSED: Answer = { data: null, error: { code: '42501' }, status: 403 };

/** Answers the requests in order and records the calls that built them. */
function stubClient(...answers: Answer[]) {
  const calls: unknown[][] = [];
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(answers.shift()).then(resolve),
  };
  for (const method of ['schema', 'from', 'select', 'eq', 'order', 'limit', 'maybeSingle', 'update', 'delete']) {
    chain[method] = (...args: unknown[]) => (calls.push([method, ...args]), chain);
  }
  return { client: chain as unknown as SupabaseClient, calls };
}

describe('#8 loadFollowRequests', () => {
  test('Given kari asks to follow me, then only pending requests to me are read, with who asks', async () => {
    const { client, calls } = stubClient(answered([{ follower: KARI_ROW }]));
    expect(await loadFollowRequests(client, ME)).toEqual({
      ok: true,
      value: [{ id: KARI, username: 'kari', displayName: null, isPrivate: false, avatarPath: null }],
    });
    expect(calls).toContainEqual(['eq', 'followee_id', ME]);
    expect(calls).toContainEqual(['eq', 'status', 'pending']);
  });
});

describe('#8 answering a request', () => {
  test('Given a request, when I accept, then only that follow is accepted', async () => {
    const { client, calls } = stubClient(answered([{ status: 'accepted' }]));
    expect(await acceptFollowRequest(client, ME, KARI)).toEqual({ ok: true, value: 'accepted' });
    expect(calls).toContainEqual(['update', { status: 'accepted' }]);
    expect(calls).toContainEqual(['eq', 'follower_id', KARI]);
    expect(calls).toContainEqual(['eq', 'followee_id', ME]);
  });

  test('Given the request was withdrawn, when I accept, then the answer is that there is none', async () => {
    const { client } = stubClient(answered([]));
    expect(await acceptFollowRequest(client, ME, KARI)).toEqual({ ok: true, value: 'none' });
  });

  test('Given a request, when I decline, then only that pending request is deleted', async () => {
    const { client, calls } = stubClient(answered([{ status: 'pending' }]));
    expect(await declineFollowRequest(client, ME, KARI)).toEqual({ ok: true, value: 'none' });
    expect(calls).toContainEqual(['delete']);
    expect(calls).toContainEqual(['eq', 'follower_id', KARI]);
    expect(calls).toContainEqual(['eq', 'followee_id', ME]);
    expect(calls).toContainEqual(['eq', 'status', 'pending']);
  });

  test('Given it was accepted on another phone, when I decline, then the follower stays and the answer says so', async () => {
    const { client } = stubClient(answered([]), answered({ status: 'accepted' }));
    expect(await declineFollowRequest(client, ME, KARI)).toEqual({ ok: true, value: 'accepted' });
  });
});

describe('#8 setProfilePrivate', () => {
  test('Given an open profile, when I make it private, then only my own profile changes and the server’s value is returned', async () => {
    const { client, calls } = stubClient(answered({ is_private: true }));
    expect(await setProfilePrivate(client, ME, true)).toEqual({ ok: true, value: true });
    expect(calls).toContainEqual(['update', { is_private: true }]);
    expect(calls).toContainEqual(['eq', 'id', ME]);
  });
});

test.each([
  ['no network', NO_NETWORK, SOCIAL_ERRORS.network.code, SOCIAL_ERRORS.network.code],
  ['the server refuses', REFUSED, SOCIAL_ERRORS.requestFailed.code, SOCIAL_ERRORS.privacyFailed.code],
])('#8 Given %s, then everything fails with the code', async (_, answer, requestCode, privacyCode) => {
  const { client } = stubClient(answer, answer, answer, answer);
  expect(await loadFollowRequests(client, ME)).toEqual({ ok: false, code: requestCode });
  expect(await acceptFollowRequest(client, ME, KARI)).toEqual({ ok: false, code: requestCode });
  expect(await declineFollowRequest(client, ME, KARI)).toEqual({ ok: false, code: requestCode });
  expect(await setProfilePrivate(client, ME, true)).toEqual({ ok: false, code: privacyCode });
});
