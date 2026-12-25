import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { GOOGLE_REDIRECT_URL, type GoogleSignInDeps, openSignInBrowser, redirectParams, signInWithGoogle, toBase64Url } from '../google';

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: {} },
  SUPABASE_CONFIG: { url: 'https://auth.test', anonKey: 'anon' },
}));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock('expo-linking', () => ({ addEventListener: jest.fn() }));

const { createHash } = jest.requireActual('crypto') as {
  createHash: (name: string) => { update: (text: string) => { digest: (encoding: string) => string } };
};
const VERIFIER = 'a'.repeat(64);
const TOKENS = { access_token: 'access', refresh_token: 'refresh' };

const response = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: () => Promise.resolve(body) }) as unknown as Response;

function setup(overrides: Partial<GoogleSignInDeps> = {}) {
  const deps = {
    config: { url: 'https://auth.test', anonKey: 'anon' },
    fetch: jest.fn().mockResolvedValue(response(200, TOKENS)),
    openBrowser: jest.fn().mockResolvedValue(`${GOOGLE_REDIRECT_URL}?code=one-time`),
    newVerifier: () => VERIFIER,
    challengeFor: (verifier: string) => Promise.resolve(toBase64Url(createHash('sha256').update(verifier).digest('base64'))),
    setSession: jest.fn().mockResolvedValue({ error: null }),
    ...overrides,
  };
  return deps;
}

describe('Google sign-in (#3)', () => {
  test('Given a user who approves, when the browser returns a code, then the code is swapped with the verifier and the session is set', async () => {
    const deps = setup();
    expect(await signInWithGoogle(deps)).toEqual({ ok: true, needsCode: false });

    const opened = new URL(jest.mocked(deps.openBrowser).mock.calls[0][0]);
    expect(opened.origin + opened.pathname).toBe('https://auth.test/auth/v1/authorize');
    expect(Object.fromEntries(opened.searchParams)).toEqual({
      provider: 'google',
      redirect_to: 'stormfit:///sign-in',
      code_challenge: createHash('sha256').update(VERIFIER).digest('base64url'),
      code_challenge_method: 's256',
      prompt: 'select_account',
    });
    const [url, init] = jest.mocked(deps.fetch).mock.calls[0];
    expect(url).toBe('https://auth.test/auth/v1/token?grant_type=pkce');
    expect(JSON.parse(init?.body as string)).toEqual({ auth_code: 'one-time', code_verifier: VERIFIER });
    expect(deps.setSession).toHaveBeenCalledWith(TOKENS);
  });

  test.each([
    ['closes the browser', null],
    ['says no to Google', `${GOOGLE_REDIRECT_URL}?error=access_denied&error_description=denied`],
  ])('Given a user who %s, then nothing is sent and there is no error', async (_name, answer) => {
    const deps = setup({ openBrowser: jest.fn().mockResolvedValue(answer) });
    expect(await signInWithGoogle(deps)).toEqual({ ok: true, needsCode: false });
    expect(deps.fetch).not.toHaveBeenCalled();
    expect(deps.setSession).not.toHaveBeenCalled();
  });

  test('Given sign-up is closed, when Supabase returns that in the fragment, then I see that the email cannot make an account', async () => {
    const deps = setup({
      openBrowser: jest.fn().mockResolvedValue(`${GOOGLE_REDIRECT_URL}#error=access_denied&error_code=signup_disabled`),
    });
    expect(await signInWithGoogle(deps)).toEqual({ ok: false, error: 'emailNotAllowed' });
  });

  test('Given the network goes away before the swap, then I see the network message', async () => {
    const deps = setup({ fetch: jest.fn().mockRejectedValue(new TypeError('Network request failed')) });
    expect(await signInWithGoogle(deps)).toEqual({ ok: false, error: 'network' });
  });

  test('Given a code that is refused, then no session is set', async () => {
    const deps = setup({ fetch: jest.fn().mockResolvedValue(response(404, { error_code: 'flow_state_not_found' })) });
    expect(await signInWithGoogle(deps)).toEqual({ ok: false, error: 'unknown' });
    expect(deps.setSession).not.toHaveBeenCalled();
  });

  test('Given a browser that cannot open, then I see an error and not a crash', async () => {
    const deps = setup({ openBrowser: jest.fn().mockRejectedValue(new Error('no browser')) });
    expect(await signInWithGoogle(deps)).toEqual({ ok: false, error: 'unknown' });
  });

  test('redirectParams reads the query and the fragment', () => {
    expect(redirectParams('stormfit:///sign-in?code=a%2Bb#sb=1')).toEqual({ code: 'a+b', sb: '1' });
  });
});

describe('openSignInBrowser', () => {
  let emit: (event: { url: string }) => void;
  const remove = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    remove.mockClear();
    jest.mocked(Linking.addEventListener).mockImplementation((_type, handler) => {
      emit = handler as typeof emit;
      return { remove } as unknown as ReturnType<typeof Linking.addEventListener>;
    });
    jest.mocked(WebBrowser.openAuthSessionAsync).mockResolvedValue({ type: 'dismiss' } as never);
  });
  afterEach(() => jest.useRealTimers());

  test('Given Android reports the browser closed first, when the link comes right after, then the link is used', async () => {
    const answer = openSignInBrowser('https://auth.test', GOOGLE_REDIRECT_URL);
    await jest.advanceTimersByTimeAsync(200);
    emit({ url: 'stormfit:///settings' });
    emit({ url: `${GOOGLE_REDIRECT_URL}?code=late` });
    expect(await answer).toBe(`${GOOGLE_REDIRECT_URL}?code=late`);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  test('Given the user closes the browser, then the answer is null after a short wait', async () => {
    const answer = openSignInBrowser('https://auth.test', GOOGLE_REDIRECT_URL);
    await jest.advanceTimersByTimeAsync(1000);
    expect(await answer).toBeNull();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
