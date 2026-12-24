/** Following another user (#7). Needs the network; the server decides the status, and nothing is stored on the phone. */
import type { SupabaseClient } from '@supabase/supabase-js';

import { ok, type Result } from '@/lib/result';

import { SOCIAL_ERRORS } from './errors';
import { request, REQUEST_TIMEOUT_MS } from './request';
import { loadUserProfile, type UserProfile } from './users';

/** `pending` is a request to a private profile that is not accepted yet (#8). */
export type FollowState = 'none' | 'pending' | 'accepted';

export interface ProfileWithFollow {
  profile: UserProfile;
  /** Whether the signed-in user follows the profile; null on their own profile. */
  follow: FollowState | null;
}

interface FollowRow {
  status: 'pending' | 'accepted';
}

export async function loadFollow(
  client: SupabaseClient,
  ownId: string,
  userId: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<FollowState>> {
  const result = await request(
    client.schema('social').from('follows').select('status').eq('follower_id', ownId).eq('followee_id', userId).maybeSingle(),
    'loadFollow',
    SOCIAL_ERRORS.followFailed,
    timeoutMs,
  );
  return result.ok ? ok((result.value as FollowRow | null)?.status ?? 'none') : result;
}

/** Follows the user and returns the status the server gave: `accepted` at once for an open profile. */
export async function followUser(
  client: SupabaseClient,
  ownId: string,
  userId: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<FollowState>> {
  const result = await request(
    client
      .schema('social')
      .from('follows')
      .upsert({ follower_id: ownId, followee_id: userId }, { onConflict: 'follower_id,followee_id', ignoreDuplicates: true })
      .select('status'),
    'followUser',
    SOCIAL_ERRORS.followFailed,
    timeoutMs,
  );
  if (!result.ok) return result;
  const [row] = result.value as FollowRow[];
  if (row) return ok(row.status);
  // No new row: already following, from another phone or a request whose answer was lost.
  return loadFollow(client, ownId, userId, timeoutMs);
}

/** Stops following, or withdraws a pending request. Fine to repeat: removing nothing is also a success. */
export async function unfollowUser(
  client: SupabaseClient,
  ownId: string,
  userId: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<FollowState>> {
  const result = await request(
    // Both ids: the user may also remove their followers, so a wider filter would delete too much.
    client.schema('social').from('follows').delete().eq('follower_id', ownId).eq('followee_id', userId),
    'unfollowUser',
    SOCIAL_ERRORS.followFailed,
    timeoutMs,
  );
  return result.ok ? ok('none') : result;
}

export async function loadProfileWithFollow(
  client: SupabaseClient,
  ownId: string,
  userId: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<ProfileWithFollow>> {
  const [profile, follow] = await Promise.all([
    loadUserProfile(client, userId, timeoutMs),
    userId === ownId ? ok(null) : loadFollow(client, ownId, userId, timeoutMs),
  ]);
  if (!profile.ok) return profile;
  if (!follow.ok) return follow;
  return ok({ profile: profile.value, follow: follow.value });
}
