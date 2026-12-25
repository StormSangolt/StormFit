/**
 * Pure rules for the sign-in / create-account form. No React, no Supabase,
 * so they are easy to test.
 */

export const MIN_PASSWORD_LENGTH = 8;
export const CODE_LENGTH = 6;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;

/**
 * New accounts by email, and new passwords, need email from the hosted project, which it cannot send yet (#4).
 * Until then new accounts are made with Google, and «Opprett konto» and «Glemt passord» are hidden.
 */
export const EMAIL_ACCOUNTS_OPEN: boolean = false;

/** What the sign-in screen shows. `start` has Google first and email as the smaller choice (#5). `forgot` asks for the email, `reset` for the code and a new password. */
export type SignInMode = 'start' | 'signIn' | 'signUp' | 'code' | 'forgot' | 'reset';

/** i18n keys in the `auth` namespace, under `errors.` */
export type AuthErrorKey =
  | 'invalidEmail'
  | 'usernameInvalid'
  | 'usernameTaken'
  | 'passwordRequired'
  | 'passwordTooShort'
  | 'passwordsDiffer'
  | 'wrongCredentials'
  | 'emailNotConfirmed'
  | 'alreadyRegistered'
  | 'emailNotAllowed'
  | 'weakPassword'
  | 'tooManyRequests'
  | 'codeInvalid'
  | 'codeFormat'
  | 'network'
  | 'unknown';

export interface SignUpForm {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trims and lower-cases, so «Storm@Gmail.com » and «storm@gmail.com» are the same account. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Usernames are stored in lower case, so «Storm» and «storm» are the same name. A leading @ is dropped. */
export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@/, '').toLowerCase();
}

/** Same rule as the check on `social.profiles.username`. */
export function validateUsername(raw: string): AuthErrorKey | null {
  return /^[a-z0-9_]{3,20}$/.test(normalizeUsername(raw)) ? null : 'usernameInvalid';
}

export function validateSignIn(email: string, password: string): AuthErrorKey | null {
  if (!EMAIL_PATTERN.test(normalizeEmail(email))) return 'invalidEmail';
  if (password.length === 0) return 'passwordRequired';
  return null;
}

export function validateEmail(email: string): AuthErrorKey | null {
  return EMAIL_PATTERN.test(normalizeEmail(email)) ? null : 'invalidEmail';
}

function validateNewPassword(password: string, confirmPassword: string): AuthErrorKey | null {
  if (password.length < MIN_PASSWORD_LENGTH) return 'passwordTooShort';
  return password === confirmPassword ? null : 'passwordsDiffer';
}

export function validateReset(code: string, password: string, confirmPassword: string): AuthErrorKey | null {
  return validateCode(code) ?? validateNewPassword(password, confirmPassword);
}

export function validateSignUp(form: SignUpForm): AuthErrorKey | null {
  if (!EMAIL_PATTERN.test(normalizeEmail(form.email))) return 'invalidEmail';
  if (validateUsername(form.username)) return 'usernameInvalid';
  return validateNewPassword(form.password, form.confirmPassword);
}

/** Keeps only digits, so a pasted «123 456» still works. */
export function cleanCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, CODE_LENGTH);
}

export function validateCode(code: string): AuthErrorKey | null {
  return cleanCode(code).length === CODE_LENGTH ? null : 'codeFormat';
}

/**
 * Maps a Supabase Auth error to a message key. Supabase sends a stable
 * `code` (e.g. `invalid_credentials`); network failures have no code and
 * are named `AuthRetryableFetchError`.
 */
export function authErrorKey(error: { code?: string; name?: string; status?: number }): AuthErrorKey {
  if (error.name === 'AuthRetryableFetchError') return 'network';
  switch (error.code) {
    case 'invalid_credentials':
      return 'wrongCredentials';
    case 'email_not_confirmed':
      return 'emailNotConfirmed';
    case 'user_already_exists':
    case 'email_exists':
      return 'alreadyRegistered';
    case 'weak_password':
      return 'weakPassword';
    case 'email_address_invalid':
      return 'invalidEmail';
    case 'email_address_not_authorized':
    case 'signup_disabled':
      return 'emailNotAllowed';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'tooManyRequests';
    case 'otp_expired':
      return 'codeInvalid';
    default:
      return error.status === 429 ? 'tooManyRequests' : 'unknown';
  }
}

/** «Send ny kode» is offered when signing in to an account whose email is not confirmed yet. */
export function canResendCode(mode: SignInMode, error: AuthErrorKey | null): boolean {
  return mode === 'signIn' && error === 'emailNotConfirmed';
}
