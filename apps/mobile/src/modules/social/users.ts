/** Finding users by username and reading one profile (#6). Needs the network; nothing is stored on the phone. */
import type { SupabaseClient } from '@supabase/supabase-js';

import { log } from '@/lib/log';
import { type AppError, fail, ok, type Result } from '@/lib/result';

import { SOCIAL_ERRORS } from './errors';

export interface UserProfile {
  id: string;
  username: string | null;
  displayName: string | null;
  isPrivate: boolean;
}

export const MIN_QUERY_LENGTH = 2;
export const MAX_RESULTS = 20;
/** Without network supabase-js can spend ~30 s renewing the session first; the user gets an answer sooner. */
export const REQUEST_TIMEOUT_MS = 10_000;

/** Only what it takes to recognize someone; the server grants few other columns. */
const COLUMNS = 'id, username, display_name, is_private';

interface ProfileRow {
  id: string;
  username: string | null;
  display_name: string | null;
  is_private: boolean;
}

const toProfile = (row: ProfileRow): UserProfile => ({
  id: row.id,
  username: row.username,
  displayName: row.display_name?.trim() || null,
  isPrivate: row.is_private,
});

/** What the user typed as a username is stored: lower case, without spaces around it or a leading @. */
export function normalizeQuery(raw: string): string {
  return raw.trim().replace(/^@/, '').toLowerCase();
}

/** The name to show first: the display name, or the username when there is none. */
export function profileName(profile: UserProfile): string | null {
  return profile.displayName ?? (profile.username ? `@${profile.username}` : null);
}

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
  if (!answer || (answer.error && answer.status === 0)) return fail(SOCIAL_ERRORS.network);
  if (answer.error) {
    const error: AppError = SOCIAL_ERRORS.readFailed;
    log.warn(error.meaning, { code: error.code, flow: 'social', operation, status: answer.status });
    return fail(error);
  }
  return ok(answer.data);
}

/** Users whose username starts with `rawQuery`, except the user searching. An exact match comes first. */
export async function searchUsers(
  client: SupabaseClient,
  ownId: string,
  rawQuery: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<UserProfile[]>> {
  const query = normalizeQuery(rawQuery);
  // No username has other characters, so there is nothing to ask the server (and no wildcard gets through).
  if (query.length < MIN_QUERY_LENGTH || !/^[a-z0-9_]+$/.test(query)) return ok([]);
  const result = await request(
    client
      .schema('social')
      .from('profiles')
      .select(COLUMNS)
      // `_` means «any character» in LIKE.
      .like('username', `${query.replace(/_/g, '\\_')}%`)
      .neq('id', ownId)
      .order('username', { ascending: true })
      .limit(MAX_RESULTS),
    'searchUsers',
    timeoutMs,
  );
  return result.ok ? ok(((result.value ?? []) as ProfileRow[]).map(toProfile)) : result;
}

export async function loadUserProfile(
  client: SupabaseClient,
  id: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<UserProfile>> {
  const result = await request(
    client.schema('social').from('profiles').select(COLUMNS).eq('id', id).maybeSingle(),
    'loadUserProfile',
    timeoutMs,
  );
  if (!result.ok) return result;
  return result.value ? ok(toProfile(result.value as ProfileRow)) : fail(SOCIAL_ERRORS.profileNotFound);
}
