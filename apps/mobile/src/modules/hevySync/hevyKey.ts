/** Save, replace and remove the user's Hevy key (#18): it goes straight to the server and is never kept on the phone. */
import type { SupabaseClient } from '@supabase/supabase-js';

import { fail, ok, type Result } from '@/lib/result';
import { supabase } from '@/lib/supabase';

import { HEVY_SYNC_ERRORS } from './errors';
import { requestFailed } from './requestFailed';

type RpcClient = Pick<SupabaseClient, 'rpc'>;

/** Whether a key is saved. The server never tells more than that. */
export async function hasHevyKey(client: RpcClient = supabase): Promise<Result<boolean>> {
  const { data, error, status } = await client.rpc('has_hevy_key');
  return error ? requestFailed(status, 'hasKey') : ok(data === true);
}

/** Saves the key, or replaces the one saved before. The server decides what can be a key. */
export async function saveHevyKey(key: string, client: RpcClient = supabase): Promise<Result> {
  const { data, error, status } = await client.rpc('save_hevy_key', { p_key: key.trim() });
  if (error) return requestFailed(status, 'saveKey');
  return data === true ? ok() : fail(HEVY_SYNC_ERRORS.invalidKey);
}

/** Removes the key. Doing it again is safe. */
export async function removeHevyKey(client: RpcClient = supabase): Promise<Result> {
  const { error, status } = await client.rpc('remove_hevy_key');
  return error ? requestFailed(status, 'removeKey') : ok();
}
