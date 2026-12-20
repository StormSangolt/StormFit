import type { Session } from '@supabase/supabase-js';

import { type LogEntry, setLogSink } from '@/lib/log';
import { AUTH_ERRORS, loadStartupSession, parseStoredSession, sessionAfterAuthEvent, type StartupDeps } from '@/modules/auth';

const SESSION = { access_token: 'token', user: { id: '00000000-0000-4000-8000-000000000001' } } as unknown as Session;

const deps = (getSession: StartupDeps['getSession'], stored: Session | null = null): StartupDeps => ({
  getSession,
  readStoredSession: () => Promise.resolve(stored),
  signInWithPassword: () => Promise.resolve({ data: { session: null }, error: null }),
  devCredentials: null,
  timeoutMs: 15_000,
  refreshWaitMs: 3_000,
});

const EXPIRED = {
  access_token: 'old',
  refresh_token: 'refresh',
  expires_at: 1_765_000_000,
  user: { id: '00000000-0000-4000-8000-000000000002' },
} as unknown as Session;
const RENEWED = { ...EXPIRED, access_token: 'new', expires_at: 1_765_100_000 } as unknown as Session;

// The auth module's index pulls in the real client, which needs env vars.
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('1.18 startup never loads forever', () => {
  let logged: LogEntry[];
  let restoreLog: () => void;
  beforeEach(() => {
    logged = [];
    restoreLog = setLogSink((e) => logged.push(e));
  });
  afterEach(() => {
    restoreLog();
    jest.useRealTimers();
  });

  it('Given a saved session, when the app starts, then it is used', async () => {
    const result = await loadStartupSession(deps(() => Promise.resolve({ data: { session: SESSION }, error: null })));
    expect(result).toEqual({ ok: true, value: SESSION });
  });

  it('Given reading the session throws, when the app starts, then I get a coded failure (error page with «Prøv igjen»), logged with the same code', async () => {
    const result = await loadStartupSession(deps(() => Promise.reject(new Error('storage broke'))));
    expect(result).toEqual({ ok: false, code: AUTH_ERRORS.startupFailed.code });
    expect(logged).toEqual([expect.objectContaining({ level: 'error', code: AUTH_ERRORS.startupFailed.code })]);
  });

  it('Given Supabase answers with an error, when the app starts, then I get a coded failure', async () => {
    const result = await loadStartupSession(
      deps(() => Promise.resolve({ data: { session: null }, error: { message: 'Failed to fetch' } })),
    );
    expect(result).toEqual({ ok: false, code: AUTH_ERRORS.startupFailed.code });
  });

  it('Given Supabase does not answer, when 15 s have passed, then I get a coded failure instead of endless loading', async () => {
    jest.useFakeTimers();
    const pending = loadStartupSession(deps(() => new Promise(() => {})));
    jest.advanceTimersByTime(15_000);
    await expect(pending).resolves.toEqual({ ok: false, code: AUTH_ERRORS.startupTimedOut.code });
    expect(logged).toEqual([expect.objectContaining({ code: AUTH_ERRORS.startupTimedOut.code })]);
  });
});

describe('#245 start offline with an expired saved session', () => {
  let restoreLog: () => void;
  beforeEach(() => {
    restoreLog = setLogSink(() => {});
  });
  afterEach(() => {
    restoreLog();
    jest.useRealTimers();
  });

  it('Given an expired saved session and no network, when renewal hangs, then I get in with the saved session after 3 s instead of the error page', async () => {
    jest.useFakeTimers();
    const pending = loadStartupSession(deps(() => new Promise(() => {}), EXPIRED));
    await jest.advanceTimersByTimeAsync(3_000);
    await expect(pending).resolves.toEqual({ ok: true, value: EXPIRED });
  });

  it('Given an expired saved session and no network, when renewal fails with a network error, then I get in with the saved session right away', async () => {
    const result = await loadStartupSession(
      deps(() => Promise.resolve({ data: { session: null }, error: { message: 'Failed to fetch' } }), EXPIRED),
    );
    expect(result).toEqual({ ok: true, value: EXPIRED });
  });

  it('Given an expired saved session and network, when renewal answers in time, then the renewed session is used', async () => {
    const result = await loadStartupSession(deps(() => Promise.resolve({ data: { session: RENEWED }, error: null }), EXPIRED));
    expect(result).toEqual({ ok: true, value: RENEWED });
  });

  it('Given the account was signed out elsewhere, when renewal is rejected and Supabase removes the saved session, then I see sign-in, not the error page', async () => {
    let stored: Session | null = EXPIRED;
    const result = await loadStartupSession({
      ...deps(() => {
        stored = null;
        return Promise.resolve({ data: { session: null }, error: { message: 'Invalid Refresh Token' } });
      }),
      readStoredSession: () => Promise.resolve(stored),
    });
    expect(result).toEqual({ ok: true, value: null });
  });

  it('Given an expired saved session, when renewal throws, then I still get in with the saved session', async () => {
    const result = await loadStartupSession(deps(() => Promise.reject(new Error('network down')), EXPIRED));
    expect(result).toEqual({ ok: true, value: EXPIRED });
  });

  it('Given what Supabase saved on the phone, when it is read at startup, then only a usable session counts', () => {
    expect(parseStoredSession(JSON.stringify(EXPIRED))).toEqual(EXPIRED);
    expect(parseStoredSession(null)).toBeNull();
    expect(parseStoredSession('not json')).toBeNull();
    expect(parseStoredSession(JSON.stringify({ ...EXPIRED, refresh_token: '' }))).toBeNull();
    expect(parseStoredSession(JSON.stringify({ ...EXPIRED, user: null }))).toBeNull();
  });

  it('Given I got in offline with the saved session, when Supabase later reports no session because renewal failed, then I stay signed in', () => {
    expect(sessionAfterAuthEvent('INITIAL_SESSION', null, EXPIRED)).toBe(EXPIRED);
  });

  it('Given I am signed in, when I sign out or Supabase removes the saved session, then I see sign-in', () => {
    expect(sessionAfterAuthEvent('SIGNED_OUT', null, EXPIRED)).toBeNull();
    expect(sessionAfterAuthEvent('INITIAL_SESSION', null, null)).toBeNull();
  });

  it('Given network comes back, when Supabase renews the session, then the renewed session is used', () => {
    expect(sessionAfterAuthEvent('TOKEN_REFRESHED', RENEWED, EXPIRED)).toBe(RENEWED);
  });
});
