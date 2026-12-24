/** Save, replace and remove the user's Hevy key (#18): it goes straight to the server and is never kept on the phone. */
import type { SupabaseClient } from '@supabase/supabase-js';

import { log } from '@/lib/log';
import { type AppError, fail, ok, type Result } from '@/lib/result';
import { supabase } from '@/lib/supabase';

import { HEVY_SYNC_ERRORS } from './errors';

type RpcClient = Pick<SupabaseClient, 'rpc'>;

/** Logs code and status only: neither the key nor the server's message. */
function failed(status: number, operation: string): { ok: false; code: string } {
  // supabase-js reports status 0 when the request never got an answer.
  const offline = status === 0;
  const reason: AppError = offline ? HEVY_SYNC_ERRORS.offline : HEVY_SYNC_ERRORS.requestFailed;
  log.warn(reason.meaning, { code: reason.code, flow: 'hevySync', operation, status: status || null, offline });
  return fail(reason);
}

/** Whether a key is saved. The server never tells more than that. */
export async function hasHevyKey(client: RpcClient = supabase): Promise<Result<boolean>> {
  const { data, error, status } = await client.rpc('has_hevy_key');
  return error ? failed(status, 'hasKey') : ok(data === true);
}

/** Saves the key, or replaces the one saved before. The server decides what can be a key. */
export async function saveHevyKey(key: string, client: RpcClient = supabase): Promise<Result> {
  const { data, error, status } = await client.rpc('save_hevy_key', { p_key: key.trim() });
  if (error) return failed(status, 'saveKey');
  return data === true ? ok() : fail(HEVY_SYNC_ERRORS.invalidKey);
}

/** Removes the key. Doing it again is safe. */
export async function removeHevyKey(client: RpcClient = supabase): Promise<Result> {
  const { error, status } = await client.rpc('remove_hevy_key');
  return error ? failed(status, 'removeKey') : ok();
}
