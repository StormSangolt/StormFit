import type { SupabaseClient } from '@supabase/supabase-js';

import { log } from '@/lib/log';
import { fail as failWith, ok, type Result } from '@/lib/result';
import { supabase } from '@/lib/supabase';
import { AUTH_ERRORS } from './errors';
import { type AuthErrorKey, authErrorKey, cleanCode, normalizeEmail, normalizeUsername } from './form';

export type AuthResult = { ok: true; needsCode: boolean } | { ok: false; error: AuthErrorKey };

type SupabaseAuthError = { code?: string; name?: string; status?: number };

/** Maps the error and logs the ones the app has no message for (code only, never the email). */
export function authFailure(error: SupabaseAuthError, operation: string): AuthResult {
  const key = authErrorKey(error);
  if (key === 'unknown') {
    const { code, name, status } = error;
    log.warn(`${AUTH_ERRORS.unmappedAuthError.meaning}: ${code ?? name ?? 'no code'} (${status ?? '-'})`, {
      code: AUTH_ERRORS.unmappedAuthError.code,
      flow: 'auth',
      operation,
      status: status ?? null,
    });
  }
  return { ok: false, error: key };
}

export async function signIn(email: string, password: string): Promise<AuthResult> {
  const { error } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password });
  return error ? authFailure(error, 'signIn') : { ok: true, needsCode: false };
}

/**
 * Creates the account. The confirmation email carries a 6-digit code (see
 * supabase/templates/confirmation.html), which the user types in `verifySignUpCode`.
 *
 * The username goes along as metadata, and the server makes the profile in the same transaction:
 * a name that is taken gives no account (#255).
 */
export async function signUp(email: string, password: string, username: string): Promise<AuthResult> {
  const name = normalizeUsername(username);
  const { data, error } = await supabase.auth.signUp({
    email: normalizeEmail(email),
    password,
    options: { data: { username: name } },
  });
  if (error) {
    // Auth has no code of its own for a taken name: supabase-js reports the 500 as AuthRetryableFetchError,
    // like no network (status 0), and other versions give a code. So on any such answer, ask the server.
    const unclear = (error.status ?? 0) >= 500 || authErrorKey(error) === 'unknown';
    if (unclear && (await isUsernameTaken(name))) return { ok: false, error: 'usernameTaken' };
    return authFailure(error, 'signUp');
  }
  // With email confirmation on, Supabase answers an already confirmed address
  // with a user that has no identities instead of an error.
  if (data.user && data.user.identities?.length === 0) return { ok: false, error: 'alreadyRegistered' };
  return { ok: true, needsCode: data.session === null };
}

async function isUsernameTaken(username: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_username_taken', { p_username: username });
  return !error && data === true;
}

export async function verifySignUpCode(email: string, code: string): Promise<AuthResult> {
  const { error } = await supabase.auth.verifyOtp({ email: normalizeEmail(email), token: cleanCode(code), type: 'signup' });
  return error ? authFailure(error, 'verifySignUpCode') : { ok: true, needsCode: false };
}

export async function resendSignUpCode(email: string): Promise<AuthResult> {
  const { error } = await supabase.auth.resend({ email: normalizeEmail(email), type: 'signup' });
  return error ? authFailure(error, 'resendSignUpCode') : { ok: true, needsCode: true };
}

/**
 * Deletes the signed-in user's account and everything it owns on the server (#28). Asking again
 * after a lost answer is safe. The session on this phone stays; the caller signs out.
 */
export async function deleteAccount(client: Pick<SupabaseClient, 'rpc'> = supabase): Promise<Result> {
  const { error, status } = await client.rpc('delete_own_account');
  if (!error) return ok();
  // supabase-js reports status 0 when the request never got an answer.
  const reason = status === 0 ? AUTH_ERRORS.deleteAccountOffline : AUTH_ERRORS.deleteAccountFailed;
  log.warn(reason.meaning, { code: reason.code, flow: 'auth', operation: 'deleteAccount', status: status || null, offline: status === 0 });
  return failWith(reason);
}

/** How long «Logg ut» waits for the server before signing out this phone alone (#246). */
export const SIGN_OUT_WAIT_MS = 700;

type AuthClient = { auth: SupabaseClient['auth'] };

/**
 * Signs out everywhere (`global`) when the server answers in time. Without
 * network, or with an expired session that supabase-js first tries to renew
 * for ~30 s, this phone is signed out after `waitMs`, so the user sees sign-in
 * at once. Then only this phone is signed out: the session is not revoked on
 * the server (it has no valid token to do it with), see #246.
 */
export async function signOut(client: AuthClient = supabase, waitMs: number = SIGN_OUT_WAIT_MS): Promise<void> {
  const remote = client.auth
    .signOut()
    .then(({ error }) => error ?? null)
    .catch((error: unknown) => error ?? new Error('signOut failed'));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), waitMs);
  });
  const answer = await Promise.race([remote, timedOut]).finally(() => clearTimeout(timer));
  if (answer === null) return;

  log.warn(answer === 'timeout' ? 'Sign-out: no answer in time, signing out this phone' : 'Sign-out failed, signing out this phone', {
    flow: 'auth',
    operation: 'signOut',
  });
  await removeSessionHere(client.auth);
}

/**
 * supabase-js's own removal (the same step `signOut({ scope: 'local' })` runs):
 * it bumps the removal epoch so a renewal still in flight cannot save the
 * session again, removes the `-user` key and PKCE verifiers, and sends
 * `SIGNED_OUT`. It is private, so actionsSupabase.test.ts runs it against the
 * real client and fails if an upgrade removes it.
 */
async function removeSessionHere(auth: SupabaseClient['auth']): Promise<void> {
  const remove = (auth as unknown as { _removeSession?: () => Promise<void> })._removeSession;
  if (typeof remove !== 'function') throw new Error('supabase-js has no _removeSession (#246)');
  await remove.call(auth);
}
