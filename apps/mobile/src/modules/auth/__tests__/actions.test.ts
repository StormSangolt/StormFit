import { type LogEntry, setLogSink } from '@/lib/log';

import { resendSignUpCode, signIn, signUp, verifySignUpCode } from '../actions';

const mockAuth = {
  signInWithPassword: jest.fn(),
  signUp: jest.fn(),
  verifyOtp: jest.fn(),
  resend: jest.fn(),
};
const mockRpc = jest.fn();
// jest.mock is hoisted above the imports; `mock`-prefixed names may be used inside it.
jest.mock('@/lib/supabase', () => ({
  supabase: {
    get auth() {
      return mockAuth;
    },
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

const USER = { id: '00000000-0000-4000-8000-000000000001', identities: [{ id: 'i1' }] };

describe('#183 create account with a code', () => {
  beforeEach(() => jest.resetAllMocks());

  it('Given a new email, when creating the account, then the app asks for the code and uses the lower-case email', async () => {
    mockAuth.signUp.mockResolvedValue({ data: { user: USER, session: null }, error: null });
    await expect(signUp(' Storm@Example.com', 'langtpassord', ' @Storm_1')).resolves.toEqual({ ok: true, needsCode: true });
    expect(mockAuth.signUp).toHaveBeenCalledWith({
      email: 'storm@example.com',
      password: 'langtpassord',
      options: { data: { username: 'storm_1' } },
    });
  });

  it('Given sign-up answers with a session (confirmation off), when creating the account, then no code is asked for', async () => {
    mockAuth.signUp.mockResolvedValue({ data: { user: USER, session: { access_token: 't' } }, error: null });
    await expect(signUp('storm@example.com', 'langtpassord', ' @Storm_1')).resolves.toEqual({ ok: true, needsCode: false });
  });

  it('Given an email that already has a confirmed account, when creating the account, then it says so', async () => {
    mockAuth.signUp.mockResolvedValue({ data: { user: { ...USER, identities: [] }, session: null }, error: null });
    await expect(signUp('storm@example.com', 'langtpassord', ' @Storm_1')).resolves.toEqual({ ok: false, error: 'alreadyRegistered' });
  });

  it('Given a pasted code with a space, when confirming, then Supabase gets the 6 digits as a sign-up code', async () => {
    mockAuth.verifyOtp.mockResolvedValue({ data: {}, error: null });
    await expect(verifySignUpCode('storm@example.com', '123 456')).resolves.toEqual({ ok: true, needsCode: false });
    expect(mockAuth.verifyOtp).toHaveBeenCalledWith({ email: 'storm@example.com', token: '123456', type: 'signup' });
  });

  it('Given an expired code, when confirming, then the message says the code is wrong or expired', async () => {
    mockAuth.verifyOtp.mockResolvedValue({ data: {}, error: { code: 'otp_expired', status: 403 } });
    await expect(verifySignUpCode('storm@example.com', '123456')).resolves.toEqual({ ok: false, error: 'codeInvalid' });
  });

  it('Given an unconfirmed account, when asking for a new code, then a sign-up code is resent', async () => {
    mockAuth.resend.mockResolvedValue({ data: {}, error: null });
    await expect(resendSignUpCode('Storm@example.com')).resolves.toEqual({ ok: true, needsCode: true });
    expect(mockAuth.resend).toHaveBeenCalledWith({ email: 'storm@example.com', type: 'signup' });
  });

  it('Given an error the app does not know, when signing in, then it is logged with SP-AUTH-003 but without the email', async () => {
    const logged: LogEntry[] = [];
    const restore = setLogSink((e) => logged.push(e));
    mockAuth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: 'brand_new_code', status: 400 } });
    await expect(signIn('storm@example.com', 'x')).resolves.toEqual({ ok: false, error: 'unknown' });
    restore();
    expect(logged).toHaveLength(1);
    expect(logged[0]?.code).toBe('SP-AUTH-003');
    expect(logged[0]?.message).toContain('brand_new_code');
    expect(logged[0]?.message).not.toContain('storm@');
  });
});

describe('#255 choose a username when creating the account', () => {
  const refused = { data: { user: null, session: null }, error: { code: 'unexpected_failure', status: 500 } };
  beforeEach(() => jest.resetAllMocks());

  it.each([
    // What supabase-js makes of the answer from a real server.
    { name: 'AuthRetryableFetchError', status: 500 },
    { code: 'unexpected_failure', status: 500 },
    { code: '23505', status: 400 },
  ])('Given a username someone has and the answer %j, when creating the account, then it says the name is taken', async (error) => {
    mockAuth.signUp.mockResolvedValue({ ...refused, error });
    mockRpc.mockResolvedValue({ data: true, error: null });
    await expect(signUp('storm@example.com', 'langtpassord', 'Storm')).resolves.toEqual({ ok: false, error: 'usernameTaken' });
    expect(mockRpc).toHaveBeenCalledWith('is_username_taken', { p_username: 'storm' });
  });

  it.each([
    [{ code: 'weak_password', status: 422 }, 'weakPassword'],
    [{ name: 'AuthRetryableFetchError', status: 0 }, 'network'],
  ])('Given the error %j, when creating the account, then the username is not checked', async (error, key) => {
    mockAuth.signUp.mockResolvedValue({ ...refused, error });
    await expect(signUp('storm@example.com', 'langtpassord', 'storm')).resolves.toEqual({ ok: false, error: key });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each([
    ['the name is free', { data: false, error: null }],
    ['the check fails', { data: null, error: { code: 'PGRST202' } }],
  ])('Given the server fails and %s, when creating the account, then it does not blame the username', async (_, answer) => {
    const restore = setLogSink(() => undefined);
    mockAuth.signUp.mockResolvedValue(refused);
    mockRpc.mockResolvedValue(answer);
    await expect(signUp('storm@example.com', 'langtpassord', 'storm')).resolves.toEqual({ ok: false, error: 'unknown' });
    restore();
  });
});
