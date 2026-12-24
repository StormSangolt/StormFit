import type { SupabaseClient } from '@supabase/supabase-js';

import { loadUserProfile, searchUsers, SOCIAL_ERRORS } from '@/modules/social';

const ME = '00000000-0000-4000-8000-000000000001';
const OLA = '00000000-0000-4000-8000-000000000002';
const OLA_ROW = { id: OLA, username: 'ola', display_name: 'Ola Nordmann', is_private: false };

/** Answers every request with `answer` and records the calls that built it. */
function stubClient(answer: Promise<unknown>) {
  const calls: unknown[][] = [];
  const chain: Record<string, unknown> = { then: answer.then.bind(answer) };
  for (const method of ['schema', 'from', 'select', 'like', 'neq', 'eq', 'order', 'limit', 'maybeSingle']) {
    chain[method] = (...args: unknown[]) => (calls.push([method, ...args]), chain);
  }
  return { client: chain as unknown as SupabaseClient, calls };
}
const answered = (data: unknown) => Promise.resolve({ data, error: null, status: 200 });

describe('#6 searchUsers', () => {
  test('Given the user «ola» exists, when I search « @OL», then ola is found with only the fields that identify a user', async () => {
    const { client, calls } = stubClient(answered([OLA_ROW]));
    expect(await searchUsers(client, ME, ' @OL')).toEqual({
      ok: true,
      value: [{ id: OLA, username: 'ola', displayName: 'Ola Nordmann', isPrivate: false }],
    });
    expect(calls).toContainEqual(['schema', 'social']);
    expect(calls).toContainEqual(['select', 'id, username, display_name, is_private']);
    expect(calls).toContainEqual(['like', 'username', 'ol%']);
    expect(calls).toContainEqual(['neq', 'id', ME]);
  });

  test('Given an underscore in the search, then it is a literal character and not a wildcard', async () => {
    const { client, calls } = stubClient(answered([]));
    await searchUsers(client, ME, 'o_a');
    expect(calls).toContainEqual(['like', 'username', 'o\\_a%']);
  });

  test.each(['o', '%%', 'ol*', 'ola nord', 'bjørn'])('Given «%s» can match no username, then the server is not asked', async (query) => {
    const { client, calls } = stubClient(answered([OLA_ROW]));
    expect(await searchUsers(client, ME, query)).toEqual({ ok: true, value: [] });
    expect(calls).toEqual([]);
  });

  test('Given no network, then the answer is the network error', async () => {
    const { client } = stubClient(Promise.resolve({ data: null, error: { message: 'Network request failed' }, status: 0 }));
    expect(await searchUsers(client, ME, 'ola')).toEqual({ ok: false, code: SOCIAL_ERRORS.network.code });
  });

  test('Given the request never answers, then the network error comes after the time limit', async () => {
    const { client } = stubClient(new Promise(() => undefined));
    expect(await searchUsers(client, ME, 'ola', 5)).toEqual({ ok: false, code: SOCIAL_ERRORS.network.code });
  });

  test('Given the server refuses, then the answer is the read error', async () => {
    const { client } = stubClient(Promise.resolve({ data: null, error: { code: '42501' }, status: 403 }));
    expect(await searchUsers(client, ME, 'ola')).toEqual({ ok: false, code: SOCIAL_ERRORS.readFailed.code });
  });
});

describe('#6 loadUserProfile', () => {
  test('Given a profile, then it is read by id', async () => {
    const { client, calls } = stubClient(answered({ ...OLA_ROW, display_name: null, is_private: true }));
    expect(await loadUserProfile(client, OLA)).toEqual({
      ok: true,
      value: { id: OLA, username: 'ola', displayName: null, isPrivate: true },
    });
    expect(calls).toContainEqual(['eq', 'id', OLA]);
  });

  test('Given the profile is gone, then it is not found', async () => {
    const { client } = stubClient(answered(null));
    expect(await loadUserProfile(client, OLA)).toEqual({ ok: false, code: SOCIAL_ERRORS.profileNotFound.code });
  });
});
