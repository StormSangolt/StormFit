/** The feed on Hjem (#11): the newest workouts of the people the user follows. Needs the network; nothing is stored on the phone. */
import type { WorkoutSummary } from '@stormfit/contracts';
import type { SupabaseClient } from '@supabase/supabase-js';

import { ok, type Result } from '@/lib/result';

import { SOCIAL_ERRORS } from './errors';
import { request, REQUEST_TIMEOUT_MS } from './request';
import { PROFILE_COLUMNS, type ProfileRow, toProfile, type UserProfile } from './users';

export interface FeedItem {
  workoutId: string;
  author: UserProfile;
  endedAt: Date;
  durationMin: number;
  notes: string | null;
  sets: number;
  /** Body weight counts, but vaguely (#259): never show it as exact. */
  volumeKg: number;
  exercises: { name: string; sets: number }[];
}

export const FEED_LIMIT = 30;

interface FeedRow {
  workout_id: string;
  started_at: string;
  ended_at: string;
  notes: string | null;
  /** The column defaults to `{}`; one such row must not take down the whole feed. */
  summary: Partial<WorkoutSummary>;
  author: ProfileRow;
}

function toFeedItem(row: FeedRow): FeedItem {
  const endedAt = new Date(row.ended_at);
  return {
    workoutId: row.workout_id,
    author: toProfile(row.author),
    endedAt,
    durationMin: Math.max(0, Math.round((endedAt.getTime() - new Date(row.started_at).getTime()) / 60_000)),
    notes: row.notes?.trim() || null,
    sets: row.summary.totalSets ?? 0,
    volumeKg: row.summary.totalVolumeKg ?? 0,
    // An exercise with only warmups has no working sets to show.
    exercises: (row.summary.exercises ?? []).filter((e) => e.sets > 0).map(({ name, sets }) => ({ name, sets })),
  };
}

/** Row level security decides whose workouts come back. The user's own are left out: they are on Profil. */
export async function loadFeed(
  client: SupabaseClient,
  ownId: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<FeedItem[]>> {
  const result = await request(
    client
      .schema('social')
      .from('feed_items')
      .select(`workout_id, started_at, ended_at, notes, summary, author:profiles(${PROFILE_COLUMNS})`)
      .neq('user_id', ownId)
      .order('ended_at', { ascending: false })
      .order('workout_id', { ascending: true })
      .limit(FEED_LIMIT),
    'loadFeed',
    SOCIAL_ERRORS.feedFailed,
    timeoutMs,
  );
  return result.ok ? ok(((result.value ?? []) as FeedRow[]).map(toFeedItem)) : result;
}
