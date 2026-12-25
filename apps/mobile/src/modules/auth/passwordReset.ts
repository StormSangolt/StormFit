/** «Glemt passord»: a 6-digit code by email, then a new password (#4). */
import type { SupabaseClient } from '@supabase/supabase-js';

import { createTemporaryClient, supabase } from '@/lib/supabase';

import { type AuthResult, fail, signIn } from './actions';
import { cleanCode, normalizeEmail } from './form';

type AuthClient = { auth: Pick<SupabaseClient['auth'], 'verifyOtp' | 'updateUser'> };

/** Sends the code. Supabase answers the same for an address without an account, so the app cannot tell either. */
export async function requestPasswordReset(email: string): Promise<AuthResult> {
  const { error } = await supabase.auth.resetPasswordForEmail(normalizeEmail(email));
  return error ? fail(error, 'requestPasswordReset') : { ok: true, needsCode: true };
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
      if (error) return fail(error, 'resetPassword.code');
      checked = { key, client };
    }

    const { error } = await checked.client.auth.updateUser({ password });
    // The same password as before is fine: it is the one the user wants, and also what a new try after a lost answer gives.
    if (error && error.code !== 'same_password') {
      if (error.status === 401 || error.status === 403) {
        checked = null;
        return { ok: false, error: 'codeInvalid' };
      }
      return fail(error, 'resetPassword.save');
    }

    const result = await signIn(address, password);
    // Whoever knew the old password is signed out on their phone. Not worth stopping for if it fails.
    if (result.ok) await supabase.auth.signOut({ scope: 'others' }).catch(() => undefined);
    return result;
  };
}
