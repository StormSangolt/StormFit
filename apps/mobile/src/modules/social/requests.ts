/** Requests to follow the signed-in user, and whether their profile is private (#8). Needs the network; the server decides the status. */
import type { SupabaseClient } from '@supabase/supabase-js';

import { fail, ok, type Result } from '@/lib/result';

import { SOCIAL_ERRORS } from './errors';
import { type FollowState, loadFollow } from './follows';
import { request, REQUEST_TIMEOUT_MS } from './request';
import { PROFILE_COLUMNS, type ProfileRow, toProfile, type UserProfile } from './users';

/** Older requests show up when newer ones are answered. */
export const MAX_REQUESTS = 100;

/** Those waiting for the user's answer, newest first. */
export async function loadFollowRequests(
  client: SupabaseClient,
  ownId: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<UserProfile[]>> {
  const result = await request(
    client
      .schema('social')
      .from('follows')
      // Both columns point at profiles, so the foreign key says which one.
      .select(`follower:profiles!follows_follower_id_fkey(${PROFILE_COLUMNS})`)
      .eq('followee_id', ownId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(MAX_REQUESTS),
    'loadFollowRequests',
    SOCIAL_ERRORS.requestFailed,
    timeoutMs,
  );
  if (!result.ok) return result;
  return ok(((result.value ?? []) as unknown as { follower: ProfileRow }[]).map((row) => toProfile(row.follower)));
}

/** Accepts a request. The answer is `none` when it was withdrawn in the meantime. */
export async function acceptFollowRequest(
  client: SupabaseClient,
  ownId: string,
  followerId: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<FollowState>> {
  const result = await request(
    client
      .schema('social')
      .from('follows')
      .update({ status: 'accepted' })
      .eq('follower_id', followerId)
      .eq('followee_id', ownId)
      .select('status'),
    'acceptFollowRequest',
    SOCIAL_ERRORS.requestFailed,
    timeoutMs,
  );
  if (!result.ok) return result;
  return ok((result.value as unknown[]).length > 0 ? 'accepted' : 'none');
}

/** Declines a request by removing it. The answer is `accepted` when it was accepted on another phone first. */
export async function declineFollowRequest(
  client: SupabaseClient,
  ownId: string,
  followerId: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<FollowState>> {
  const result = await request(
    client
      .schema('social')
      .from('follows')
      .delete()
      .eq('follower_id', followerId)
      .eq('followee_id', ownId)
      // Only a request: an old list must not remove someone who is a follower by now.
      .eq('status', 'pending')
      .select('status'),
    'declineFollowRequest',
    SOCIAL_ERRORS.requestFailed,
    timeoutMs,
  );
  if (!result.ok) return result;
  if ((result.value as unknown[]).length > 0) return ok('none');
  return loadFollow(client, followerId, ownId, timeoutMs);
}

/** Makes the user's own profile private or open, and returns what the server stored. Followers stay followers. */
export async function setProfilePrivate(
  client: SupabaseClient,
  ownId: string,
  isPrivate: boolean,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<boolean>> {
  const result = await request(
    client.schema('social').from('profiles').update({ is_private: isPrivate }).eq('id', ownId).select('is_private').maybeSingle(),
    'setProfilePrivate',
    SOCIAL_ERRORS.privacyFailed,
    timeoutMs,
  );
  if (!result.ok) return result;
  const row = result.value as { is_private: boolean } | null;
  return row ? ok(row.is_private) : fail(SOCIAL_ERRORS.profileNotFound);
}
