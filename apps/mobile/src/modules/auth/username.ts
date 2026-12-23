/** The user's own username (#255), for accounts made before it was part of sign-up. Needs the network. */
import type { SupabaseClient } from '@supabase/supabase-js';

import { log } from '@/lib/log';
import { type AppError, fail, ok, type Result } from '@/lib/result';

import { AUTH_ERRORS } from './errors';
import { normalizeUsername, validateUsername } from './form';

/** Without network supabase-js can spend ~30 s renewing the session first; the user gets an answer sooner. */
const REQUEST_TIMEOUT_MS = 10_000;

interface Answer {
  data: unknown;
  error: { code?: string } | null;
  status: number;
}

async function request(query: PromiseLike<Answer>, operation: string, timeoutMs: number): Promise<Result<unknown>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  // A rejected request never got an answer either.
  const answer = await Promise.race([Promise.resolve(query).catch(() => null), timeout]);
  clearTimeout(timer);
  // supabase-js reports status 0 when the request never got an answer.
  if (!answer || (answer.error && answer.status === 0)) return fail(AUTH_ERRORS.usernameNetwork);
  if (!answer.error) return ok(answer.data);
  if (answer.error.code === '23505') return fail(AUTH_ERRORS.usernameTaken);
  const error: AppError = AUTH_ERRORS.usernameFailed;
  log.warn(error.meaning, { code: error.code, flow: 'auth', operation, status: answer.status });
  return fail(error);
}

const usernameOf = (data: unknown): string | null => (data as { username: string | null } | null)?.username ?? null;

export async function loadUsername(
  client: SupabaseClient,
  userId: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<string | null>> {
  const result = await request(
    client.schema('social').from('profiles').select('username').eq('id', userId).maybeSingle(),
    'loadUsername',
    timeoutMs,
  );
  return result.ok ? ok(usernameOf(result.value)) : result;
}

/** Sets the username of a user who has none, and returns the one they now have. */
export async function chooseUsername(
  client: SupabaseClient,
  userId: string,
  raw: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<string | null>> {
  if (validateUsername(raw)) return fail(AUTH_ERRORS.usernameInvalid);
  const result = await request(
    client
      .schema('social')
      .from('profiles')
      .update({ username: normalizeUsername(raw) })
      .eq('id', userId)
      // Chosen on another phone in the meantime: that name stays.
      .is('username', null)
      .select('username')
      .maybeSingle(),
    'chooseUsername',
    timeoutMs,
  );
  if (!result.ok) return result;
  return result.value ? ok(usernameOf(result.value)) : loadUsername(client, userId, timeoutMs);
}
