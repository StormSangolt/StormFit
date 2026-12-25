/** Finding users by username and reading one profile (#6). Needs the network; nothing is stored on the phone. */
import type { SupabaseClient } from '@supabase/supabase-js';

import { fail, ok, type Result } from '@/lib/result';

import { SOCIAL_ERRORS } from './errors';
import { request, REQUEST_TIMEOUT_MS } from './request';

export interface UserProfile {
  id: string;
  username: string | null;
  displayName: string | null;
  isPrivate: boolean;
  /** The picture's path in the `avatars` bucket, or null without one (#2). */
  avatarPath?: string | null;
}

export const MIN_QUERY_LENGTH = 2;
export const MAX_RESULTS = 20;

/** Only what it takes to recognize someone; the server grants few other columns. */
export const PROFILE_COLUMNS = 'id, username, display_name, is_private, avatar_url';

export interface ProfileRow {
  id: string;
  username: string | null;
  display_name: string | null;
  is_private: boolean;
  avatar_url?: string | null;
}

export const toProfile = (row: ProfileRow): UserProfile => ({
  id: row.id,
  username: row.username,
  displayName: row.display_name?.trim() || null,
  isPrivate: row.is_private,
  avatarPath: row.avatar_url ?? null,
});

/** What the user typed as a username is stored: lower case, without spaces around it or a leading @. */
export function normalizeQuery(raw: string): string {
  return raw.trim().replace(/^@/, '').toLowerCase();
}

/** The name to show first: the display name, or the username when there is none. */
export function profileName(profile: UserProfile): string | null {
  return profile.displayName ?? (profile.username ? `@${profile.username}` : null);
}

/** Users whose username starts with `rawQuery`, the user searching included (#267). An exact match comes first. */
export async function searchUsers(
  client: SupabaseClient,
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
      .select(PROFILE_COLUMNS)
      // `_` means «any character» in LIKE.
      .like('username', `${query.replace(/_/g, '\\_')}%`)
      .order('username', { ascending: true })
      .limit(MAX_RESULTS),
    'searchUsers',
    SOCIAL_ERRORS.readFailed,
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
    client.schema('social').from('profiles').select(PROFILE_COLUMNS).eq('id', id).maybeSingle(),
    'loadUserProfile',
    SOCIAL_ERRORS.readFailed,
    timeoutMs,
  );
  if (!result.ok) return result;
  return result.value ? ok(toProfile(result.value as ProfileRow)) : fail(SOCIAL_ERRORS.profileNotFound);
}
