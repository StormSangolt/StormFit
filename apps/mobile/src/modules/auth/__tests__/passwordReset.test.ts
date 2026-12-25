import { setLogSink } from '@/lib/log';

import { createPasswordReset, requestPasswordReset } from '../passwordReset';

const mockAuth = { resetPasswordForEmail: jest.fn(), signInWithPassword: jest.fn(), signOut: jest.fn() };
jest.mock('@/lib/supabase', () => ({
  supabase: {
    get auth() {
      return mockAuth;
    },
  },
  createTemporaryClient: jest.fn(),
}));

const EMAIL = 'storm@example.com';

function setUp() {
  const temporary = { verifyOtp: jest.fn().mockResolvedValue({ error: null }), updateUser: jest.fn().mockResolvedValue({ error: null }) };
  const reset = createPasswordReset(() => ({ auth: temporary }));
  return { temporary, reset };
}

describe('#4 forgotten password', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockAuth.signInWithPassword.mockResolvedValue({ error: null });
    mockAuth.signOut.mockResolvedValue({ error: null });
  });

  it('Given an email, when asking for a new password, then a code is sent to the lower-case email', async () => {
    mockAuth.resetPasswordForEmail.mockResolvedValue({ error: null });
    await expect(requestPasswordReset(' Storm@Example.com')).resolves.toEqual({ ok: true, needsCode: true });
    expect(mockAuth.resetPasswordForEmail).toHaveBeenCalledWith(EMAIL);
  });

  it('Given a code was just sent, when asking again too soon, then the answer is the same as for an unknown email', async () => {
    mockAuth.resetPasswordForEmail.mockResolvedValue({ error: { code: 'over_email_send_rate_limit', status: 429 } });
    await expect(requestPasswordReset(EMAIL)).resolves.toEqual({ ok: true, needsCode: true });
  });

  it('Given the right code, when saving a new password, then I am signed in with it and other phones are signed out', async () => {
    const { temporary, reset } = setUp();
    await expect(reset(EMAIL, '123 456', 'nytt-passord')).resolves.toEqual({ ok: true, needsCode: false });
    expect(temporary.verifyOtp).toHaveBeenCalledWith({ email: EMAIL, token: '123456', type: 'recovery' });
    expect(temporary.updateUser).toHaveBeenCalledWith({ password: 'nytt-passord' });
    expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: 'nytt-passord' });
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'others' });
  });

  it('Given a wrong code, when saving, then nothing is changed and I am not signed in', async () => {
    const { temporary, reset } = setUp();
    temporary.verifyOtp.mockResolvedValue({ error: { code: 'otp_expired', status: 403 } });
    await expect(reset(EMAIL, '000000', 'nytt-passord')).resolves.toEqual({ ok: false, error: 'codeInvalid' });
    expect(temporary.updateUser).not.toHaveBeenCalled();
    expect(mockAuth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('Given the password was refused, when trying another one, then the used code is not checked again', async () => {
    const { temporary, reset } = setUp();
    temporary.updateUser.mockResolvedValueOnce({ error: { code: 'weak_password', status: 422 } });
    await expect(reset(EMAIL, '123456', 'passord1')).resolves.toEqual({ ok: false, error: 'weakPassword' });
    expect(mockAuth.signInWithPassword).not.toHaveBeenCalled();
    await expect(reset(EMAIL, '123456', 'bedre-passord')).resolves.toEqual({ ok: true, needsCode: false });
    expect(temporary.verifyOtp).toHaveBeenCalledTimes(1);
  });

  it('Given the network went away after the password was saved, when trying again, then I am signed in', async () => {
    const { temporary, reset } = setUp();
    mockAuth.signInWithPassword.mockResolvedValueOnce({ error: { name: 'AuthRetryableFetchError', status: 0 } });
    await expect(reset(EMAIL, '123456', 'nytt-passord')).resolves.toEqual({ ok: false, error: 'network' });
    temporary.updateUser.mockResolvedValue({ error: { code: 'same_password', status: 422 } });
    await expect(reset(EMAIL, '123456', 'nytt-passord')).resolves.toEqual({ ok: true, needsCode: false });
  });

  it('Given the checked code has run out, when saving, then I am asked for a new code', async () => {
    const { temporary, reset } = setUp();
    temporary.updateUser.mockResolvedValue({ error: { code: 'session_not_found', status: 403 } });
    await expect(reset(EMAIL, '123456', 'nytt-passord')).resolves.toEqual({ ok: false, error: 'codeInvalid' });
  });

  it('Given an unknown error, when saving, then it is logged without the email', async () => {
    const logged: string[] = [];
    const restore = setLogSink((entry) => logged.push(entry.message));
    const { temporary, reset } = setUp();
    temporary.updateUser.mockResolvedValue({ error: { code: 'brand_new_code', status: 400 } });
    await expect(reset(EMAIL, '123456', 'nytt-passord')).resolves.toEqual({ ok: false, error: 'unknown' });
    restore();
    expect(logged.join()).toContain('brand_new_code');
    expect(logged.join()).not.toContain('storm@');
  });
});
