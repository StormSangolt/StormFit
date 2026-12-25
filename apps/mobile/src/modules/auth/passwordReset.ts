/** «Glemt passord»: a 6-digit code by email, then a new password (#4). */
import type { SupabaseClient } from '@supabase/supabase-js';

import { log } from '@/lib/log';
import { createTemporaryClient, supabase } from '@/lib/supabase';

import { type AuthResult, authFailure, signIn } from './actions';
import { cleanCode, normalizeEmail } from './form';

type AuthClient = { auth: Pick<SupabaseClient['auth'], 'verifyOtp' | 'updateUser'> };

/**
 * Sends the code. Asked again too soon, Supabase refuses only for an address that has an account. The
 * app then goes on as usual: it does not show who has an account, and the code already sent still works.
 */
export async function requestPasswordReset(email: string): Promise<AuthResult> {
  const { error } = await supabase.auth.resetPasswordForEmail(normalizeEmail(email));
  if (error && error.code !== 'over_email_send_rate_limit') return authFailure(error, 'requestPasswordReset');
  return { ok: true, needsCode: true };
}

/**
 * Checks the code and saves the new password with a client of its own, so the app is not signed in
 * before the password is changed. A code works once: the checked client is kept, so a new try after
 * a weak password or lost network does not need a new code.
 */
export function createPasswordReset(temporaryClient: () => AuthClient = createTemporaryClient) {
  let checked: { key: string; client: AuthClient } | null = null;

  return async function resetPassword(email: string, code: string, password: string): Promise<AuthResult> {
    const address = normalizeEmail(email);
    const token = cleanCode(code);
    const key = `${address} ${token}`;
    if (checked?.key !== key) {
      const client = temporaryClient();
      const { error } = await client.auth.verifyOtp({ email: address, token, type: 'recovery' });
      if (error) return authFailure(error, 'resetPassword.code');
      checked = { key, client };
    }

    const { error } = await checked.client.auth.updateUser({ password });
    // The same password as before is fine: it is the one the user wants, and also what a new try after a lost answer gives.
    if (error && error.code !== 'same_password') {
      if (error.status === 401 || error.status === 403 || error.name === 'AuthSessionMissingError') {
        checked = null;
        return { ok: false, error: 'codeInvalid' };
      }
      return authFailure(error, 'resetPassword.save');
    }

    const result = await signIn(address, password);
    // Whoever knew the old password is signed out on their phone. Not worth stopping for if it fails.
    if (result.ok) {
      const { error: othersError } = await supabase.auth.signOut({ scope: 'others' });
      if (othersError) log.warn('Password reset: other phones were not signed out', { flow: 'auth', operation: 'resetPassword.others' });
    }
    return result;
  };
}
