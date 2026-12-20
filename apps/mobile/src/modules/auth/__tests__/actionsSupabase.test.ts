import { createClient, type Session } from '@supabase/supabase-js';

import { guardTokenRefresh } from '@/lib/authRefreshGuard';
import { setLogSink } from '@/lib/log';

import { signOut } from '../actions';

// actions.ts imports the real client, which needs env vars.
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const URL = 'https://example.supabase.co';
const KEY = 'sb-example-auth-token';
const NOW_S = Math.floor(Date.now() / 1000);
const USER = { id: '00000000-0000-4000-8000-000000000002', aud: 'authenticated', app_metadata: {}, user_metadata: {} };
const session = (access: string, expiresAt: number) =>
  ({ access_token: access, refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600, expires_at: expiresAt, user: USER }) as unknown as Session;

type Call = { url: string; answer: (status: number, body?: unknown) => void };

/** A real supabase-js client whose network answers only when the test says so. */
function clientWith(saved: Session, open: Call[][]) {
  const store = new Map<string, string>([[KEY, JSON.stringify(saved)]]);
  const calls: Call[] = [];
  const fetchImpl = ((input: RequestInfo | URL) =>
    new Promise<Response>((resolve) => {
      calls.push({
        url: String(input),
        answer: (status, body) =>
          resolve(new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })),
      });
    })) as typeof fetch;
  const client = createClient(URL, 'anon', {
    auth: {
      storage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
      storageKey: KEY,
      autoRefreshToken: false,
      persistSession: true,
      detectSessionInUrl: false,
    },
    global: { fetch: guardTokenRefresh(fetchImpl) },
  });
  const events: string[] = [];
  open.push(calls);
  client.auth.onAuthStateChange((event) => void events.push(event));
  return { client, store, calls, events };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('#246 real supabase-js: «Logg ut» without network', () => {
  let restoreLog: () => void;
  const open: Call[][] = [];
  beforeEach(() => {
    restoreLog = setLogSink(() => {});
  });
  afterEach(() => {
    // Answer what is still waiting, so supabase-js stops retrying.
    open.splice(0).forEach((calls) => calls.forEach((c) => c.answer(400, { error: 'invalid_grant' })));
    restoreLog();
  });

  it('Given an expired session and no network, when I sign out, then I see sign-in within 1 s', async () => {
    const { client, store, events } = clientWith(session('old', NOW_S - 600), open);
    const started = Date.now();
    await signOut(client, 300);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(store.has(KEY)).toBe(false);
    expect(events).toContain('SIGNED_OUT');
  });

  it('Given I signed out without network, when the network comes back and the renewal succeeds, then I stay signed out', async () => {
    const { client, store, calls, events } = clientWith(session('old', NOW_S - 600), open);
    await signOut(client, 300);
    const refresh = calls.find((c) => c.url.includes('grant_type=refresh_token'));
    expect(refresh).toBeDefined();
    refresh?.answer(200, { ...session('new', NOW_S + 3600), refresh_token: 'refresh2' });
    await settle();
    expect(store.has(KEY)).toBe(false);
    expect(events).not.toContain('TOKEN_REFRESHED');
    calls.filter((c) => c.url.includes('/logout')).forEach((c) => c.answer(204));
    await settle();
    expect(store.has(KEY)).toBe(false);
  });

  it('Given a valid session and network, when I sign out, then it signs out everywhere on the server', async () => {
    const { client, store, calls } = clientWith(session('valid', NOW_S + 3600), open);
    const done = signOut(client, 5_000);
    await settle();
    const logout = calls.find((c) => c.url.includes('/logout'));
    expect(logout?.url).toContain('scope=global');
    logout?.answer(204);
    await done;
    expect(store.has(KEY)).toBe(false);
  });
});
