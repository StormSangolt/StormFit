import { createClient, type Session } from '@supabase/supabase-js';

import { guardTokenRefresh } from '@/lib/authRefreshGuard';
import { setLogSink } from '@/lib/log';
import { loadStartupSession, parseStoredSession, type StartupDeps } from '@/modules/auth';

// The auth module's index pulls in the real client, which needs env vars.
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const URL = 'https://example.supabase.co';
const KEY = 'sb-example-auth-token';
const NOW_S = Math.floor(Date.now() / 1000);
const EXPIRED = {
  access_token: 'old',
  refresh_token: 'refresh',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: NOW_S - 600,
  user: { id: '00000000-0000-4000-8000-000000000002', aud: 'authenticated', app_metadata: {}, user_metadata: {} },
} as unknown as Session;

function depsFor(client: { auth: { getSession: () => ReturnType<StartupDeps['getSession']> } }, saved: Map<string, string>): StartupDeps {
  return {
    getSession: () => client.auth.getSession(),
    readStoredSession: () => Promise.resolve(parseStoredSession(saved.get(KEY) ?? null)),
    signInWithPassword: () => Promise.resolve({ data: { session: null }, error: null }),
    devCredentials: null,
    timeoutMs: 15_000,
    refreshWaitMs: 3_000,
  };
}

function clientWith(fetchImpl: typeof fetch) {
  const saved = new Map<string, string>([[KEY, JSON.stringify(EXPIRED)]]);
  const storage = {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
    removeItem: (k: string) => void saved.delete(k),
  };
  const client = createClient(URL, 'anon', {
    auth: { storage, storageKey: KEY, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false },
    global: { fetch: guardTokenRefresh(fetchImpl) },
  });
  return { client, saved };
}

describe('#245 real supabase-js: expired session without network', () => {
  let restoreLog: () => void;
  beforeEach(() => {
    restoreLog = setLogSink(() => {});
  });
  afterEach(() => restoreLog());

  it('Given an expired saved session and a network that never answers, when the app starts, then I get in with the saved session', async () => {
    const { client, saved } = clientWith(() => new Promise(() => {}));
    const started = Date.now();
    const result = await loadStartupSession({
      getSession: () => client.auth.getSession(),
      readStoredSession: () => Promise.resolve(parseStoredSession(saved.get(KEY) ?? null)),
      signInWithPassword: () => Promise.resolve({ data: { session: null }, error: null }),
      devCredentials: null,
      timeoutMs: 15_000,
      refreshWaitMs: 100,
    });
    expect(result).toEqual({ ok: true, value: expect.objectContaining({ user: expect.objectContaining({ id: EXPIRED.user.id }) }) });
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it('Given gym Wi-Fi answers the renewal with its own HTML page, when the app starts, then the saved session is kept and I get in', async () => {
    let calls = 0;
    const { client, saved } = clientWith(() => {
      if (calls++ === 0) {
        return Promise.resolve(new Response('<html>Logg inn på Wi-Fi</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
      }
      // supabase-js retries a failed renewal with backoff timers. Let the retry hang so the
      // timers do not outlive the test (which made Jest log after tests were done).
      return new Promise<Response>(() => {});
    });
    const result = await loadStartupSession(depsFor(client, saved));
    expect(result).toEqual({ ok: true, value: expect.objectContaining({ user: expect.objectContaining({ id: EXPIRED.user.id }) }) });
    expect(saved.has(KEY)).toBe(true);
  });

  it('Given the server rejects the refresh token, when the app starts, then I see sign-in', async () => {
    const { client, saved } = clientWith(() =>
      Promise.resolve(
        new Response(JSON.stringify({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    const result = await loadStartupSession({
      getSession: () => client.auth.getSession(),
      readStoredSession: () => Promise.resolve(parseStoredSession(saved.get(KEY) ?? null)),
      signInWithPassword: () => Promise.resolve({ data: { session: null }, error: null }),
      devCredentials: null,
      timeoutMs: 15_000,
      refreshWaitMs: 2_000,
    });
    expect(result).toEqual({ ok: true, value: null });
  });
});
