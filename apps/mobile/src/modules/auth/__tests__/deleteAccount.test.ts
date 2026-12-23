import { createClient } from '@supabase/supabase-js';

import { setLogSink } from '@/lib/log';

import { deleteAccount } from '../actions';
import { AUTH_ERRORS } from '../errors';

// actions.ts imports the real client, which needs env vars.
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

/** The real supabase-js with a network that gives this answer. */
const clientAnswering = (fetchImpl: () => Promise<Response>) => {
  const fetchMock = jest.fn(fetchImpl);
  const auth = { autoRefreshToken: false, persistSession: false };
  return { client: createClient('https://example.supabase.co', 'anon', { auth, global: { fetch: fetchMock as typeof fetch } }), fetchMock };
};

describe('#28 delete account on the server', () => {
  let restoreLog: () => void;
  beforeEach(() => {
    restoreLog = setLogSink(() => {});
  });
  afterEach(() => restoreLog());

  test('Given the server deletes the account, then it is ok, and the call names no user', async () => {
    const { client, fetchMock } = clientAnswering(async () => new Response(null, { status: 204 }));
    await expect(deleteAccount(client)).resolves.toMatchObject({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toBe('https://example.supabase.co/rest/v1/rpc/delete_own_account');
    expect(init.body).toBe('{}');
  });

  test('Given no network, then it says there was no answer', async () => {
    const { client } = clientAnswering(() => Promise.reject(new TypeError('Network request failed')));
    await expect(deleteAccount(client)).resolves.toEqual({ ok: false, code: AUTH_ERRORS.deleteAccountOffline.code });
  });

  test('Given the server refuses, then it fails with its own code', async () => {
    const { client } = clientAnswering(async () => new Response('{"code":"42501","message":"no"}', { status: 403 }));
    await expect(deleteAccount(client)).resolves.toEqual({ ok: false, code: AUTH_ERRORS.deleteAccountFailed.code });
  });
});
