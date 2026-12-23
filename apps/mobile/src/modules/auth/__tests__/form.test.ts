import { authErrorKey, canResendCode, cleanCode, normalizeEmail, normalizeUsername, validateCode, validateSignIn, validateSignUp, validateUsername } from '../form';

describe('create account form', () => {
  const ok = { email: 'Storm@Example.com ', username: 'storm', password: 'langtpassord', confirmPassword: 'langtpassord' };

  it('Given a valid email and two equal passwords of 8+ characters, when submitting, then it is accepted', () => {
    expect(validateSignUp(ok)).toBeNull();
  });

  it('Given a password shorter than 8 characters, when submitting, then it asks for a longer one', () => {
    expect(validateSignUp({ ...ok, password: 'kort123', confirmPassword: 'kort123' })).toBe('passwordTooShort');
  });

  it('Given two different passwords, when submitting, then it says they differ', () => {
    expect(validateSignUp({ ...ok, confirmPassword: 'Langtpassord' })).toBe('passwordsDiffer');
  });

  it('Given an email without a domain, when submitting, then it says the email is invalid', () => {
    expect(validateSignUp({ ...ok, email: 'storm@' })).toBe('invalidEmail');
    expect(validateSignIn('storm', 'x')).toBe('invalidEmail');
  });

  it('Given an empty password, when signing in, then it asks for the password', () => {
    expect(validateSignIn('storm@example.com', '')).toBe('passwordRequired');
  });

  it('Given an email with capitals and spaces, when used, then it becomes the same lower-case address', () => {
    expect(normalizeEmail(' Storm@Example.COM ')).toBe('storm@example.com');
  });
});

describe('sign-up code', () => {
  it('Given a pasted code with spaces, when typed, then only the 6 digits are kept', () => {
    expect(cleanCode('123 456')).toBe('123456');
    expect(cleanCode('1234567')).toBe('123456');
  });

  it('Given fewer than 6 digits, when confirming, then it says the code has 6 digits', () => {
    expect(validateCode('12345')).toBe('codeFormat');
    expect(validateCode('123456')).toBeNull();
  });
});

describe('Supabase errors become clear messages', () => {
  it.each([
    [{ code: 'invalid_credentials' }, 'wrongCredentials'],
    [{ code: 'email_not_confirmed' }, 'emailNotConfirmed'],
    [{ code: 'user_already_exists' }, 'alreadyRegistered'],
    [{ code: 'weak_password' }, 'weakPassword'],
    [{ code: 'email_address_invalid' }, 'invalidEmail'],
    [{ code: 'email_address_not_authorized' }, 'emailNotAllowed'],
    [{ code: 'over_email_send_rate_limit' }, 'tooManyRequests'],
    [{ code: 'otp_expired' }, 'codeInvalid'],
    [{ name: 'AuthRetryableFetchError' }, 'network'],
    [{ status: 429 }, 'tooManyRequests'],
    [{ code: 'something_new' }, 'unknown'],
  ] as const)('Given %j, then the message is %s', (error, key) => {
    expect(authErrorKey(error)).toBe(key);
  });
});

describe('unconfirmed email', () => {
  it('Given sign-in fails because the email is not confirmed, then «Send ny kode» is offered', () => {
    expect(canResendCode('signIn', 'emailNotConfirmed')).toBe(true);
    expect(canResendCode('signIn', 'wrongCredentials')).toBe(false);
    expect(canResendCode('signUp', 'emailNotConfirmed')).toBe(false);
  });
});

describe('username (#255)', () => {
  it.each(['storm', ' @Storm_99 ', 'abc', 'a'.repeat(20)])('Given «%s», when submitting, then it is accepted', (name) => {
    expect(validateUsername(name)).toBeNull();
  });

  it.each(['', 'ab', 'a'.repeat(21), 'bjørn', 'to ord', 'a-b-c', 'storm\n1'])('Given «%s», when submitting, then it is refused', (name) => {
    expect(validateUsername(name)).toBe('usernameInvalid');
  });

  it('Given capitals and a leading @, when used, then it becomes the stored name', () => {
    expect(normalizeUsername(' @Storm_99 ')).toBe('storm_99');
  });
});
