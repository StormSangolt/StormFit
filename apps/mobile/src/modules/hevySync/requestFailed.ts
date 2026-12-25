/** Turns a failed request about Hevy sync into a result, and logs it without the key or the server's message. */
import { log } from '@/lib/log';
import { type AppError, fail } from '@/lib/result';

import { HEVY_SYNC_ERRORS } from './errors';

export function requestFailed(status: number, operation: string): { ok: false; code: string } {
  // supabase-js reports status 0 when the request never got an answer.
  const offline = status === 0;
  const reason: AppError = offline ? HEVY_SYNC_ERRORS.offline : HEVY_SYNC_ERRORS.requestFailed;
  log.warn(reason.meaning, { code: reason.code, flow: 'hevySync', operation, status: status || null, offline });
  return fail(reason);
}
